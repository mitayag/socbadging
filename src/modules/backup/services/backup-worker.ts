import type { PrismaClient } from "@prisma/client";

import { backupAgentRequest } from "./backup-agent-client";
import {
  classifyBackupFailure,
  queueBackupNotification,
  type QueueBackupNotificationInput,
} from "./backup-notification-queue";

const agent = backupAgentRequest;

const missedScheduleGraceMs = 60 * 60 * 1000;

async function queueSafely(
  db: PrismaClient,
  actorUserId: string,
  inputs: QueueBackupNotificationInput[],
) {
  if (!inputs.length) return;
  try {
    await db.$transaction(async (tx) => {
      for (const input of inputs) {
        await queueBackupNotification(tx, { ...input, createdByUserId: actorUserId });
      }
    });
  } catch {
    await db.auditLog
      .create({
        data: {
          actorUserId,
          action: "backup.notification_queue_failed",
          entityType: "BackupNotification",
          contextJson: { eventTypes: inputs.map((input) => input.eventType) },
        },
      })
      .catch(() => undefined);
  }
}

export async function processBackupSchedule(db: PrismaClient, now = new Date()) {
  const schedule = await db.backupSchedule.findUnique({ where: { id: "default" } });
  let processed = 0;
  if (schedule?.enabled && schedule.updatedByUserId) {
    const scheduledFor = schedule.nextRunAt;
    const missed =
      scheduledFor !== null && scheduledFor.getTime() < now.getTime() - missedScheduleGraceMs;
    if (missed) {
      const nextRunAt = new Date(now.getTime() + schedule.intervalHours * 3600_000);
      await db.$transaction(async (tx) => {
        await tx.backupSchedule.update({
          where: { id: "default" },
          data: { nextRunAt },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: schedule.updatedByUserId!,
            action: "backup.schedule_missed",
            entityType: "BackupSchedule",
            entityId: "default",
            contextJson: {
              scheduledFor: scheduledFor.toISOString(),
              nextRunAt: nextRunAt.toISOString(),
            },
          },
        });
      });
      await queueSafely(db, schedule.updatedByUserId, [
        {
          eventType: "SCHEDULE_MISSED",
          scheduledFor,
          nextRunAt,
          intervalHours: schedule.intervalHours,
        },
      ]);
    } else if (!scheduledFor || scheduledFor <= now) {
      const job = await db.backupJob.create({
        data: {
          type: "SCHEDULED",
          status: "RUNNING",
          requestedByUserId: schedule.updatedByUserId,
          startedAt: now,
        },
      });
      try {
        const result = (await (
          await agent("/v1/backups", { method: "POST", body: "{}" })
        ).json()) as {
          artifactName: string;
          checksumSha256: string;
          sizeBytes: number;
          offsiteReplication?: {
            status: "replicated" | "already_replicated" | "failed" | "not_configured";
            checksumSha256?: string;
            replicatedAt?: string;
            failureCode?: string;
            failureReason?: string;
          };
        };
        const offsite = result.offsiteReplication ?? { status: "not_configured" as const };
        await db.$transaction(async (tx) => {
          await tx.backupJob.update({
            where: { id: job.id },
            data: {
              status: "SUCCEEDED",
              artifactName: result.artifactName,
              checksumSha256: result.checksumSha256,
              sizeBytes: BigInt(result.sizeBytes),
              finishedAt: new Date(),
            },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: schedule.updatedByUserId!,
              action: "backup.scheduled",
              entityType: "BackupJob",
              entityId: job.id,
              contextJson: {
                artifactName: result.artifactName,
                offsiteStatus: offsite.status,
              },
            },
          });
          if (offsite.status === "replicated" || offsite.status === "already_replicated") {
            await tx.auditLog.create({
              data: {
                actorUserId: schedule.updatedByUserId!,
                action: "backup.offsite_replicated",
                entityType: "BackupJob",
                entityId: job.id,
                contextJson: {
                  status: offsite.status,
                  checksum: offsite.checksumSha256 ?? null,
                  replicatedAt: offsite.replicatedAt ?? null,
                },
              },
            });
          }
          if (offsite.status === "failed") {
            await tx.auditLog.create({
              data: {
                actorUserId: schedule.updatedByUserId!,
                action: "backup.offsite_replication_failed",
                entityType: "BackupJob",
                entityId: job.id,
                contextJson: {
                  failureCode: offsite.failureCode ?? "OFFSITE_REPLICATION_FAILED",
                  failureReason: offsite.failureReason ?? "Off-site replication did not complete.",
                },
              },
            });
          }
        });
        await queueSafely(db, schedule.updatedByUserId, [
          { eventType: "BACKUP_SUCCEEDED", backupJobId: job.id },
          ...(offsite.status === "failed"
            ? [
                {
                  eventType: "OFFSITE_REPLICATION_FAILED" as const,
                  backupJobId: job.id,
                  failureReason:
                    offsite.failureReason ??
                    "The off-site replication copy could not be confirmed.",
                  recommendedAction:
                    offsite.failureCode === "OFFSITE_INSUFFICIENT_STORAGE"
                      ? "Free or expand off-site storage capacity, then retry off-site replication. The local encrypted backup remains available."
                      : "Check the approved off-site destination, permissions, capacity, and agent logs. The local encrypted backup remains available.",
                },
              ]
            : []),
        ]);
      } catch (error) {
        const classification = classifyBackupFailure(error);
        await db.backupJob.update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            finishedAt: new Date(),
            errorCode: classification.errorCode,
          },
        });
        await db.auditLog.create({
          data: {
            actorUserId: schedule.updatedByUserId,
            action: "backup.scheduled_failed",
            entityType: "BackupJob",
            entityId: job.id,
            contextJson: { safeDiagnosticCode: classification.errorCode },
          },
        });
        await queueSafely(db, schedule.updatedByUserId, [
          {
            eventType: classification.eventType,
            backupJobId: job.id,
            failureReason: classification.failureReason,
            recommendedAction: classification.recommendedAction,
          },
        ]);
      }
      await db.backupSchedule.update({
        where: { id: "default" },
        data: {
          lastRunAt: now,
          nextRunAt: new Date(now.getTime() + schedule.intervalHours * 3600_000),
        },
      });
      processed += 1;
    }
  }
  if (schedule) {
    const cutoff = new Date(now.getTime() - schedule.retentionDays * 24 * 3600_000);
    const stale = await db.backupJob.findMany({
      where: {
        createdAt: { lt: cutoff },
        status: { in: ["SUCCEEDED", "VERIFIED"] },
        artifactName: { not: null },
      },
      take: 20,
    });
    for (const job of stale) {
      try {
        await agent(`/v1/backups/${encodeURIComponent(job.artifactName!)}`, { method: "DELETE" });
        await db.backupJob.update({ where: { id: job.id }, data: { status: "DELETED" } });
        await db.auditLog.create({
          data: {
            actorUserId: schedule.updatedByUserId ?? job.requestedByUserId,
            action: "backup.retention_deleted",
            entityType: "BackupJob",
            entityId: job.id,
          },
        });
      } catch {
        // Retention retries on the next cycle.
      }
    }
  }
  return { processed };
}
