import type { PrismaClient } from "@prisma/client";

import { applicationUrlFor } from "@/config/app-url";
import { isRecipientAllowedByPolicy } from "@/config/env";
import { isRecipientSuppressed } from "@/modules/notifications/services/recipient-suppression-core";
import {
  calculateNextAttempt,
  classifySmtpFailure,
} from "@/modules/notifications/services/retry-policy";
import type { DeliveryWorkerConfig } from "@/modules/notifications/services/delivery-worker";
import type { SmtpTransport } from "@/modules/notifications/services/smtp-client";
import {
  renderMonitoringReminderEmail,
  type ReminderRequirement,
} from "@/modules/notifications/templates/monitoring-reminder-email";

async function fail(db: PrismaClient, id: string, code: string, category: string, now: Date) {
  await db.monitoringReminder.updateMany({
    where: { id, status: "PROCESSING" },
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
      action: "monitoring.reminder_failed",
      entityType: "MonitoringReminder",
      entityId: id,
      contextJson: { safeDiagnosticCode: code, category, at: now.toISOString() },
    },
  });
}

export async function processMonitoringReminders(
  db: PrismaClient,
  smtp: SmtpTransport,
  config: DeliveryWorkerConfig,
  now = new Date(),
) {
  const candidates = await db.monitoringReminder.findMany({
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
    const claimToken = crypto.randomUUID();
    const claimExpiresAt = new Date(now.getTime() + config.claimLeaseSeconds * 1000);
    const claimed = await db.monitoringReminder.updateMany({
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
    const row = await db.monitoringReminder.findUniqueOrThrow({ where: { id: candidate.id } });
    processed += 1;
    if (await isRecipientSuppressed(db, row.recipientEmail)) {
      await fail(db, row.id, "RECIPIENT_SUPPRESSED", "SUPPRESSED", now);
      mailStatus = "degraded";
      continue;
    }
    if (!isRecipientAllowedByPolicy(config.recipientPolicy, row.recipientEmail, config.allowlist)) {
      await fail(db, row.id, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && !config.externalEnabled) {
      await fail(db, row.id, "EXTERNAL_EMAIL_DISABLED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && config.controlledAcceptanceOnly) {
      await fail(db, row.id, "CONTROLLED_ACCEPTANCE_REQUIRED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    let supportContact: string | null = null;
    try {
      const setting = await db.systemSetting.findUnique({
        where: { id: "default" },
        select: { supportContact: true },
      });
      supportContact = setting?.supportContact ?? null;
    } catch {
      supportContact = null;
    }
    const requirements = row.requirementsJson as ReminderRequirement[];
    const email = renderMonitoringReminderEmail({
      facultyName: row.recipientName,
      requirements,
      link: applicationUrlFor(
        requirements[0]
          ? `/classes/${encodeURIComponent(requirements[0].classId)}/issued`
          : "/monitoring",
      ),
      ...(supportContact ? { supportContact } : {}),
    });
    try {
      const result = await smtp.send({ to: row.recipientEmail, email });
      await db.monitoringReminder.updateMany({
        where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
        data: {
          status: "SENT",
          attemptCount: { increment: 1 },
          claimToken: null,
          claimExpiresAt: null,
          sentAt: now,
          providerStatus: "ACCEPTED",
          providerStatusAt: now,
          providerMessageId: result.messageId?.slice(0, 191) ?? null,
        },
      });
      await db.auditLog.create({
        data: {
          actorUserId: row.createdByUserId,
          action: "monitoring.reminder_sent",
          entityType: "MonitoringReminder",
          entityId: row.id,
          contextJson: { recipientUserId: row.recipientUserId, requirements: requirements.length },
        },
      });
    } catch (error) {
      const category = classifySmtpFailure(error) === "PERMANENT" ? "PERMANENT" : "TRANSIENT";
      const attemptCount = row.attemptCount + 1;
      if (attemptCount >= config.maxAttempts) {
        await fail(db, row.id, "SMTP_DELIVERY_FAILED", category, now);
      } else {
        await db.monitoringReminder.updateMany({
          where: { id: row.id, status: "PROCESSING" },
          data: {
            status: "RETRY_SCHEDULED",
            attemptCount,
            claimToken: null,
            claimExpiresAt: null,
            lastErrorCategory: category,
            nextAttemptAt: calculateNextAttempt(
              now,
              attemptCount,
              config.retryBaseDelaySeconds,
              3600,
            ),
          },
        });
      }
      mailStatus = "degraded";
    }
  }
  return { processed, mailStatus };
}
