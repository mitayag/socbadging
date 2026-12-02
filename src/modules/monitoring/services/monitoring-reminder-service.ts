import "server-only";

import { createHash } from "node:crypto";

import type { PrismaClient } from "@prisma/client";

import { getServerEnv, isRecipientAllowedByPolicy } from "@/config/env";
import { requirePermission } from "@/modules/access/services/faculty-permission-service";
import type { Actor } from "@/modules/identity/types";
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
import { getPublicSystemSettings } from "@/modules/settings/services/system-settings-service";
import { prisma } from "@/platform/db/prisma";

import { getMonitoringReport, type MonitoringRow } from "./monitoring-service";

const eligibleStatuses = new Set(["BADGE_NOT_ASSIGNED", "OUTSTANDING", "OVERDUE", "NOT_YET_DUE"]);

function requirementFor(row: MonitoringRow): ReminderRequirement {
  return {
    classId: row.classId,
    badgeDefinitionId: row.badgeDefinitionId,
    courseCode: row.courseCode,
    courseTitle: row.courseTitle,
    section: row.section,
    term: row.term,
    academicYear: row.academicYear,
    gradingPeriod: row.gradingPeriod,
    badgeName: row.badgeName,
    deadlineAt: row.deadlineAt,
    enrolled: row.enrolled,
    issued: row.issued,
    notIssued: row.notIssued,
    status: row.status,
  };
}

function parseKey(key: string) {
  const [classId, badgeDefinitionId] = key.split("|");
  if (!classId || !badgeDefinitionId) throw new Error("Invalid reminder requirement.");
  return { classId, badgeDefinitionId };
}

function reminderLink(row: MonitoringRow) {
  return new URL(
    `/classes/${encodeURIComponent(row.classId)}/issued`,
    getServerEnv().APP_URL,
  ).toString();
}

function dedupeKey(facultyId: string, requirementsList: ReminderRequirement[], now: Date) {
  const bucket = Math.floor(now.getTime() / (24 * 60 * 60 * 1000));
  const requirements = requirementsList
    .map((row) => `${row.classId}|${row.badgeDefinitionId}`)
    .sort()
    .join(",");
  return createHash("sha256")
    .update(`monitoring-reminder:${facultyId}:${requirements}:${bucket}`)
    .digest("hex");
}

export async function previewMonitoringReminders(actor: Actor, keys: string[]) {
  await requirePermission(actor, "monitoring.remind");
  const report = await getMonitoringReport(actor, { pageSize: 5000 });
  const selected: MonitoringRow[] = [];
  for (const key of [...new Set(keys)]) {
    const { classId, badgeDefinitionId } = parseKey(key);
    const row = report.rows.find(
      (item) => item.classId === classId && item.badgeDefinitionId === badgeDefinitionId,
    );
    if (!row) throw new Error("A selected reminder requirement is outside your scope.");
    if (!eligibleStatuses.has(row.status) || row.notIssued === 0) {
      throw new Error("A selected requirement is not eligible for a reminder.");
    }
    selected.push(row);
  }
  const facultyIds = [...new Set(selected.map((row) => row.facultyId))];
  const users = await prisma.user.findMany({
    where: { id: { in: facultyIds }, role: "FACULTY", status: "ACTIVE" },
    select: { id: true, name: true, email: true },
  });
  const userById = new Map(users.map((user) => [user.id, user]));
  const groups = facultyIds.map((facultyId) => {
    const rows = selected.filter((row) => row.facultyId === facultyId);
    const user = userById.get(facultyId);
    if (!user) throw new Error("A selected faculty account is unavailable.");
    return {
      facultyId,
      facultyName: user.name,
      recipientEmail: user.email,
      requirements: rows.map(requirementFor),
      link: reminderLink(rows[0]!),
    };
  });
  return { groups, keys: selected.map((row) => `${row.classId}|${row.badgeDefinitionId}`) };
}

export async function queueMonitoringReminders(actor: Actor, keys: string[]) {
  const preview = await previewMonitoringReminders(actor, keys);
  const now = new Date();
  const created = [];
  for (const group of preview.groups) {
    const key = dedupeKey(group.facultyId, group.requirements, now);
    const existing = await prisma.monitoringReminder.findUnique({ where: { dedupeKey: key } });
    if (existing) continue;
    const reminder = await prisma.$transaction(async (tx) => {
      const row = await tx.monitoringReminder.create({
        data: {
          dedupeKey: key,
          recipientUserId: group.facultyId,
          recipientEmail: group.recipientEmail,
          recipientName: group.facultyName,
          requirementsJson: group.requirements,
          createdByUserId: actor.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "monitoring.reminder_queued",
          entityType: "MonitoringReminder",
          entityId: row.id,
          contextJson: {
            recipientUserId: group.facultyId,
            requirements: group.requirements.length,
          },
        },
      });
      return row;
    });
    created.push(reminder);
  }
  return { created, groups: preview.groups };
}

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
      supportContact = (await getPublicSystemSettings()).supportContact;
    } catch {
      supportContact = null;
    }
    const requirements = row.requirementsJson as ReminderRequirement[];
    const email = renderMonitoringReminderEmail({
      facultyName: row.recipientName,
      requirements,
      link: requirements[0]
        ? new URL(
            `/classes/${encodeURIComponent(requirements[0].classId)}/issued`,
            getServerEnv().APP_URL,
          ).toString()
        : new URL("/monitoring", getServerEnv().APP_URL).toString(),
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
          contextJson: {
            recipientUserId: row.recipientUserId,
            requirements: requirements.length,
          },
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
