import { randomUUID } from "node:crypto";

import type { BackupNotification, PrismaClient } from "@prisma/client";

import { applicationUrlFor } from "@/config/app-url";
import { getServerEnv, isRecipientAllowedByPolicy } from "@/config/env";
import type { DeliveryWorkerConfig } from "@/modules/notifications/services/delivery-worker";
import { isRecipientSuppressed } from "@/modules/notifications/services/recipient-suppression-core";
import {
  calculateNextAttempt,
  classifySmtpFailure,
} from "@/modules/notifications/services/retry-policy";
import type { SmtpTransport } from "@/modules/notifications/services/smtp-client";
import { renderBackupNotificationEmail } from "@/modules/notifications/templates/backup-notification-email";

import {
  isBackupNotificationEventEnabled,
  loadBackupNotificationConfiguration,
} from "./backup-notification-settings-core";
import type { BackupNotificationPayload } from "./backup-notification-types";

function payloadFor(row: BackupNotification): BackupNotificationPayload {
  const value = row.payloadJson;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid backup notification payload.");
  }
  const payload = value as Record<string, unknown>;
  if (payload.eventType !== row.eventType || typeof payload.occurredAt !== "string") {
    throw new Error("Invalid backup notification payload.");
  }
  return payload as unknown as BackupNotificationPayload;
}

async function fail(
  db: PrismaClient,
  row: BackupNotification,
  code: string,
  category: string,
  now: Date,
) {
  await db.backupNotification.updateMany({
    where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
    data: {
      status: "FAILED",
      attemptCount: { increment: 1 },
      claimToken: null,
      claimExpiresAt: null,
      safeDiagnosticCode: code,
      lastErrorCategory: category,
    },
  });
  await db.auditLog.create({
    data: {
      actorUserId: row.createdByUserId,
      action: "backup.notification_failed",
      entityType: "BackupNotification",
      entityId: row.id,
      contextJson: {
        eventType: row.eventType,
        safeDiagnosticCode: code,
        category,
        at: now.toISOString(),
      },
    },
  });
}

export async function processBackupNotifications(
  db: PrismaClient,
  smtp: SmtpTransport,
  config: DeliveryWorkerConfig,
  now = new Date(),
) {
  const candidates = await db.backupNotification.findMany({
    where: {
      OR: [
        { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
        { status: "PROCESSING", claimExpiresAt: { lte: now } },
      ],
    },
    orderBy: { nextAttemptAt: "asc" },
    take: config.batchSize,
  });
  let processed = 0;
  let mailStatus: "ready" | "degraded" = "ready";
  for (const candidate of candidates) {
    const claimToken = randomUUID();
    const claimExpiresAt = new Date(now.getTime() + config.claimLeaseSeconds * 1000);
    const claimed = await db.backupNotification.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
          { status: "PROCESSING", claimExpiresAt: { lte: now } },
        ],
      },
      data: { status: "PROCESSING", claimToken, claimExpiresAt },
    });
    if (claimed.count !== 1) continue;
    const row = await db.backupNotification.findUniqueOrThrow({ where: { id: candidate.id } });
    processed += 1;

    const settings = await loadBackupNotificationConfiguration(db);
    if (!isBackupNotificationEventEnabled(settings, row.eventType)) {
      await fail(db, row, "NOTIFICATION_DISABLED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    const recipient = await db.user.findUnique({
      where: { id: row.recipientUserId },
      select: { name: true, email: true, role: true, status: true, deletedAt: true },
    });
    if (
      !recipient ||
      recipient.role !== "ADMIN" ||
      recipient.status !== "ACTIVE" ||
      recipient.deletedAt !== null ||
      !settings.recipientUserIds.includes(row.recipientUserId)
    ) {
      await fail(db, row, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (await isRecipientSuppressed(db, recipient.email)) {
      await fail(db, row, "RECIPIENT_SUPPRESSED", "SUPPRESSED", now);
      mailStatus = "degraded";
      continue;
    }
    if (!isRecipientAllowedByPolicy(config.recipientPolicy, recipient.email, config.allowlist)) {
      await fail(db, row, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && !config.externalEnabled) {
      await fail(db, row, "EXTERNAL_EMAIL_DISABLED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && config.controlledAcceptanceOnly) {
      await fail(db, row, "CONTROLLED_ACCEPTANCE_REQUIRED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }

    let email;
    try {
      email = renderBackupNotificationEmail({
        recipientName: recipient.name,
        payload: payloadFor(row),
        portalUrl: applicationUrlFor("/backups"),
        timeZone: getServerEnv().INSTITUTIONAL_TIMEZONE,
      });
    } catch {
      await fail(db, row, "INVALID_PAYLOAD", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }

    try {
      const result = await smtp.send({ to: recipient.email, email });
      await db.backupNotification.updateMany({
        where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
        data: {
          status: "SENT",
          attemptCount: { increment: 1 },
          claimToken: null,
          claimExpiresAt: null,
          sentAt: now,
          smtpAcceptedAt: now,
          providerStatus: "ACCEPTED",
          providerStatusAt: now,
          providerMessageId: result.messageId?.slice(0, 191) ?? null,
          lastErrorCategory: null,
          safeDiagnosticCode: null,
        },
      });
      await db.auditLog.create({
        data: {
          actorUserId: row.createdByUserId,
          action: "backup.notification_sent",
          entityType: "BackupNotification",
          entityId: row.id,
          contextJson: { eventType: row.eventType, recipientUserId: row.recipientUserId },
        },
      });
    } catch (error) {
      const category = classifySmtpFailure(error) === "PERMANENT" ? "PERMANENT" : "TRANSIENT";
      const attemptCount = row.attemptCount + 1;
      if (attemptCount >= config.maxAttempts) {
        await fail(db, row, "SMTP_DELIVERY_FAILED", category, now);
      } else {
        await db.backupNotification.updateMany({
          where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
          data: {
            status: "RETRY_SCHEDULED",
            attemptCount,
            claimToken: null,
            claimExpiresAt: null,
            lastErrorCategory: category,
            safeDiagnosticCode: "SMTP_DELIVERY_FAILED",
            nextAttemptAt: calculateNextAttempt(
              now,
              attemptCount,
              config.retryBaseDelaySeconds,
              3600,
            ),
          },
        });
        await db.auditLog.create({
          data: {
            actorUserId: row.createdByUserId,
            action: "backup.notification_retry_scheduled",
            entityType: "BackupNotification",
            entityId: row.id,
            contextJson: {
              eventType: row.eventType,
              recipientUserId: row.recipientUserId,
              attemptCount,
              category,
            },
          },
        });
      }
      mailStatus = "degraded";
    }
  }
  return { processed, mailStatus };
}
