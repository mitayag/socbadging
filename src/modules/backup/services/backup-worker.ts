import type { PrismaClient } from "@prisma/client";

import {
  classifyBackupFailure,
  queueBackupNotification,
  type QueueBackupNotificationInput,
} from "./backup-notification-queue";

function agentConfig() {
  const token = process.env.BACKUP_AGENT_TOKEN;
  if (!token) return null;
  return {
    url: (process.env.BACKUP_AGENT_URL ?? "http://127.0.0.1:3200").replace(/\/$/, ""),
    token,
  };
}

async function agent(path: string, init: RequestInit = {}) {
  const config = agentConfig();
  if (!config) throw new Error("Backup agent is not configured.");
  const response = await fetch(`${config.url}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${config.token}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Backup agent operation failed.");
  }
  return response;
}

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
          offsiteReplicationFailed?: boolean;
        };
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
              contextJson: { artifactName: result.artifactName },
            },
          });
          if (result.offsiteReplicationFailed) {
            await tx.auditLog.create({
              data: {
                actorUserId: schedule.updatedByUserId!,
                action: "backup.offsite_replication_failed",
                entityType: "BackupJob",
                entityId: job.id,
              },
            });
          }
        });
        await queueSafely(db, schedule.updatedByUserId, [
          { eventType: "BACKUP_SUCCEEDED", backupJobId: job.id },
          ...(result.offsiteReplicationFailed
            ? [{ eventType: "OFFSITE_REPLICATION_FAILED" as const, backupJobId: job.id }]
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
