import type { PrismaClient } from "@prisma/client";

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
  if (!response.ok) throw new Error("Backup agent operation failed.");
  return response;
}

export async function processBackupSchedule(db: PrismaClient, now = new Date()) {
  const schedule = await db.backupSchedule.findUnique({ where: { id: "default" } });
  let processed = 0;
  if (
    schedule?.enabled &&
    schedule.updatedByUserId &&
    (!schedule.nextRunAt || schedule.nextRunAt <= now)
  ) {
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
      };
      await db.backupJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          artifactName: result.artifactName,
          checksumSha256: result.checksumSha256,
          sizeBytes: BigInt(result.sizeBytes),
          finishedAt: new Date(),
        },
      });
      await db.auditLog.create({
        data: {
          actorUserId: schedule.updatedByUserId,
          action: "backup.scheduled",
          entityType: "BackupJob",
          entityId: job.id,
          contextJson: { artifactName: result.artifactName },
        },
      });
    } catch {
      await db.backupJob.update({
        where: { id: job.id },
        data: { status: "FAILED", finishedAt: new Date(), errorCode: "SCHEDULED_BACKUP_FAILED" },
      });
      await db.auditLog.create({
        data: {
          actorUserId: schedule.updatedByUserId,
          action: "backup.scheduled_failed",
          entityType: "BackupJob",
          entityId: job.id,
        },
      });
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
