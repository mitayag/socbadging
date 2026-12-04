import {
  Prisma,
  type BackupJob,
  type BackupNotificationEventType,
  type BackupRestoreDrill,
} from "@prisma/client";

import { backupNotificationSubject } from "@/modules/notifications/templates/backup-notification-email";

import {
  isBackupNotificationEventEnabled,
  loadBackupNotificationConfiguration,
} from "./backup-notification-settings-core";
import type { BackupNotificationPayload } from "./backup-notification-types";

export type BackupFailureClassification = {
  eventType: "INSUFFICIENT_STORAGE" | "BACKUP_FAILED";
  errorCode: "INSUFFICIENT_STORAGE" | "BACKUP_FAILED";
  failureReason: string;
  recommendedAction: string;
};

export function classifyBackupFailure(error: unknown): BackupFailureClassification {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (
    message.includes("insufficient backup storage") ||
    message.includes("insufficient storage") ||
    message.includes("no space left")
  ) {
    return {
      eventType: "INSUFFICIENT_STORAGE",
      errorCode: "INSUFFICIENT_STORAGE",
      failureReason: "The backup agent reported insufficient storage capacity.",
      recommendedAction: "Free or expand backup storage capacity, then run a new backup.",
    };
  }
  return {
    eventType: "BACKUP_FAILED",
    errorCode: "BACKUP_FAILED",
    failureReason: "The backup operation did not complete successfully.",
    recommendedAction:
      "Review the backup job and agent logs, correct the cause, and run a new backup.",
  };
}

function defaultFailureReason(eventType: BackupNotificationEventType): string | undefined {
  switch (eventType) {
    case "BACKUP_FAILED":
      return "The backup operation did not complete successfully.";
    case "VERIFICATION_FAILED":
      return "The encrypted backup could not be verified.";
    case "OFFSITE_REPLICATION_FAILED":
      return "The off-site replication copy could not be confirmed.";
    case "INSUFFICIENT_STORAGE":
      return "The backup agent reported insufficient storage capacity.";
    case "SCHEDULE_MISSED":
      return "A scheduled backup did not run within the configured grace period.";
    case "RESTORE_DRILL_FAILED":
      return "The isolated restoration drill did not complete successfully.";
    default:
      return undefined;
  }
}

function defaultRecommendedAction(eventType: BackupNotificationEventType): string {
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return "Verify the backup from the Backup & Restore page and retain the result for recovery evidence.";
    case "BACKUP_FAILED":
      return "Review the backup job and agent logs, correct the cause, and run a new backup.";
    case "VERIFICATION_FAILED":
      return "Create a new backup. If verification continues to fail, contact the platform administrator.";
    case "OFFSITE_REPLICATION_FAILED":
      return "Check the off-site storage target and backup agent logs. The local encrypted backup remains available.";
    case "INSUFFICIENT_STORAGE":
      return "Free or expand backup storage capacity, then run a new backup.";
    case "SCHEDULE_MISSED":
      return "Review the notification worker and backup schedule, then confirm the next scheduled run.";
    case "RESTORE_DRILL_PASSED":
      return "Record the successful drill outcome and keep the backup artifact for the retention period.";
    case "RESTORE_DRILL_FAILED":
      return "Review the drill result and agent logs, then repeat the drill with a verified backup artifact.";
  }
}

function cooldownBucket(now: Date, cooldownMinutes: number): number {
  return Math.floor(now.getTime() / (Math.max(1, cooldownMinutes) * 60_000));
}

function dedupeBase(
  eventType: BackupNotificationEventType,
  scope: string,
  now: Date,
  cooldownMinutes: number,
): string {
  const base = `backup:${eventType}:${scope}`;
  if (eventType === "OFFSITE_REPLICATION_FAILED") {
    return `backup:${eventType}:${cooldownBucket(now, cooldownMinutes)}`;
  }
  if (eventType === "VERIFICATION_FAILED" || eventType === "INSUFFICIENT_STORAGE") {
    return `${base}:${cooldownBucket(now, cooldownMinutes)}`;
  }
  return base;
}

function buildPayload(
  input: QueueBackupNotificationInput,
  job: BackupJob | null,
  drill: (BackupRestoreDrill & { backupJob: BackupJob }) | null,
  now: Date,
): BackupNotificationPayload {
  const failureReason =
    input.failureReason ??
    (input.eventType === "BACKUP_SUCCEEDED" ? undefined : defaultFailureReason(input.eventType));
  return {
    eventType: input.eventType,
    occurredAt: now.toISOString(),
    ...(job
      ? {
          backupJobId: job.id,
          backupType: job.type,
          backupStatus: job.status,
          ...(job.artifactName ? { artifactName: job.artifactName } : {}),
          ...(job.checksumSha256 ? { checksumSha256: job.checksumSha256 } : {}),
          ...(job.sizeBytes !== null ? { sizeBytes: job.sizeBytes.toString() } : {}),
          verificationStatus: job.verificationStatus,
          ...(job.finishedAt ? { finishedAt: job.finishedAt.toISOString() } : {}),
        }
      : {}),
    ...(drill
      ? {
          backupDrillId: drill.id,
          drillStatus: drill.status,
          backupJobId: drill.backupJob.id,
          backupType: drill.backupJob.type,
          backupStatus: drill.backupJob.status,
          ...(drill.backupJob.artifactName ? { artifactName: drill.backupJob.artifactName } : {}),
          ...(drill.backupJob.checksumSha256
            ? { checksumSha256: drill.backupJob.checksumSha256 }
            : {}),
          ...(drill.backupJob.sizeBytes !== null
            ? { sizeBytes: drill.backupJob.sizeBytes.toString() }
            : {}),
          ...(drill.finishedAt ? { finishedAt: drill.finishedAt.toISOString() } : {}),
          ...(drill.status === "FAILED" && drill.result
            ? { failureReason: drill.result.slice(0, 2000) }
            : {}),
        }
      : {}),
    ...(input.scheduledFor ? { scheduledFor: input.scheduledFor.toISOString() } : {}),
    ...(input.nextRunAt ? { nextRunAt: input.nextRunAt.toISOString() } : {}),
    ...(input.intervalHours ? { intervalHours: input.intervalHours } : {}),
    ...(failureReason ? { failureReason } : {}),
    recommendedAction: input.recommendedAction ?? defaultRecommendedAction(input.eventType),
  };
}

export type QueueBackupNotificationInput = {
  eventType: BackupNotificationEventType;
  backupJobId?: string;
  backupDrillId?: string;
  createdByUserId?: string | null;
  scheduledFor?: Date;
  nextRunAt?: Date;
  intervalHours?: number;
  failureReason?: string;
  recommendedAction?: string;
  now?: Date;
};

export async function queueBackupNotification(
  tx: Prisma.TransactionClient,
  input: QueueBackupNotificationInput,
): Promise<{ queued: number; notificationIds: string[] }> {
  const now = input.now ?? new Date();
  const settings = await loadBackupNotificationConfiguration(tx);
  if (!isBackupNotificationEventEnabled(settings, input.eventType)) {
    return { queued: 0, notificationIds: [] };
  }
  if (!settings.recipientUserIds.length) return { queued: 0, notificationIds: [] };

  const job = input.backupJobId
    ? await tx.backupJob.findUnique({ where: { id: input.backupJobId } })
    : null;
  if (input.backupJobId && !job) throw new Error("Backup job not found.");
  const drill = input.backupDrillId
    ? await tx.backupRestoreDrill.findUnique({
        where: { id: input.backupDrillId },
        include: { backupJob: true },
      })
    : null;
  if (input.backupDrillId && !drill) throw new Error("Restore drill not found.");

  switch (input.eventType) {
    case "BACKUP_SUCCEEDED":
    case "OFFSITE_REPLICATION_FAILED":
      if (!job || (job.status !== "SUCCEEDED" && job.status !== "VERIFIED")) {
        return { queued: 0, notificationIds: [] };
      }
      break;
    case "BACKUP_FAILED":
      if (!job || job.status !== "FAILED") return { queued: 0, notificationIds: [] };
      break;
    case "VERIFICATION_FAILED":
      if (!job || job.verificationStatus !== "FAILED") {
        return { queued: 0, notificationIds: [] };
      }
      break;
    case "INSUFFICIENT_STORAGE":
      if (!job || job.status !== "FAILED" || job.errorCode !== "INSUFFICIENT_STORAGE") {
        return { queued: 0, notificationIds: [] };
      }
      break;
    case "RESTORE_DRILL_PASSED":
      if (!drill || drill.status !== "PASSED") return { queued: 0, notificationIds: [] };
      break;
    case "RESTORE_DRILL_FAILED":
      if (!drill || drill.status !== "FAILED") return { queued: 0, notificationIds: [] };
      break;
    case "SCHEDULE_MISSED":
      if (!input.scheduledFor) throw new Error("Missed schedule requires the scheduled time.");
      break;
  }

  const recipients = await tx.user.findMany({
    where: {
      id: { in: settings.recipientUserIds },
      role: "ADMIN",
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  if (!recipients.length) return { queued: 0, notificationIds: [] };

  const payload = buildPayload(input, job, drill, now);
  const subject = backupNotificationSubject(input.eventType);
  const scope =
    job?.id ?? drill?.id ?? input.scheduledFor?.toISOString() ?? input.eventType.toLowerCase();
  const base = dedupeBase(input.eventType, scope, now, settings.cooldownMinutes);
  const notificationIds: string[] = [];

  for (const recipient of recipients) {
    const dedupeKey = `${base}:${recipient.id}`.slice(0, 191);
    const existing = await tx.backupNotification.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (existing) continue;
    try {
      const notification = await tx.backupNotification.create({
        data: {
          eventType: input.eventType,
          dedupeKey,
          ...(job ? { backupJobId: job.id } : {}),
          ...(drill ? { backupDrillId: drill.id } : {}),
          recipientUserId: recipient.id,
          recipientEmail: recipient.email,
          recipientName: recipient.name,
          subject,
          payloadJson: payload as unknown as Prisma.InputJsonValue,
          createdByUserId: input.createdByUserId ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: input.createdByUserId ?? null,
          action: "backup.notification_queued",
          entityType: "BackupNotification",
          entityId: notification.id,
          contextJson: {
            eventType: input.eventType,
            recipientUserId: recipient.id,
            backupJobId: job?.id ?? null,
            backupDrillId: drill?.id ?? null,
          },
        },
      });
      notificationIds.push(notification.id);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
    }
  }
  return { queued: notificationIds.length, notificationIds };
}
