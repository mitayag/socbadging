import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { requirePermission } from "@/modules/access/services/faculty-permission-service";
import { authenticateWithPassword } from "@/modules/identity/services/authenticate";
import { prismaAuthenticationRepository } from "@/modules/identity/repositories/prisma-authentication-repository";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { backupAgentRequest } from "./backup-agent-client";
import {
  classifyBackupFailure,
  queueBackupNotification,
  type QueueBackupNotificationInput,
} from "./backup-notification-queue";

const agent = backupAgentRequest;

async function queueBackupNotificationsSafely(
  actorUserId: string,
  inputs: QueueBackupNotificationInput[],
) {
  if (!inputs.length) return;
  try {
    await prisma.$transaction(async (tx) => {
      for (const input of inputs) {
        await queueBackupNotification(tx, { ...input, createdByUserId: actorUserId });
      }
    });
  } catch {
    await prisma.auditLog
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

export async function listBackups(actor: Actor) {
  await requirePermission(actor, "backup.view");
  return prisma.backupJob.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { requestedBy: { select: { name: true } } },
  });
}

export async function createBackup(actor: Actor, type: "MANUAL" | "PRE_UPGRADE" = "MANUAL") {
  await requirePermission(actor, "backup.manage");
  const job = await prisma.backupJob.create({
    data: { type, status: "RUNNING", requestedByUserId: actor.id, startedAt: new Date() },
  });
  try {
    const result = (await (await agent("/v1/backups", { method: "POST", body: "{}" })).json()) as {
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
    const updated = await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "backup.created",
          entityType: "BackupJob",
          entityId: job.id,
          contextJson: {
            type,
            artifactName: result.artifactName,
            checksum: result.checksumSha256,
            offsiteStatus: offsite.status,
          },
        },
      });
      if (offsite.status === "replicated" || offsite.status === "already_replicated") {
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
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
            actorUserId: actor.id,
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
      return tx.backupJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          artifactName: result.artifactName,
          checksumSha256: result.checksumSha256,
          sizeBytes: BigInt(result.sizeBytes),
          finishedAt: new Date(),
        },
      });
    });
    await queueBackupNotificationsSafely(actor.id, [
      { eventType: "BACKUP_SUCCEEDED", backupJobId: job.id },
      ...(offsite.status === "failed"
        ? [
            {
              eventType: "OFFSITE_REPLICATION_FAILED" as const,
              backupJobId: job.id,
              failureReason:
                offsite.failureReason ?? "The off-site replication copy could not be confirmed.",
              recommendedAction:
                offsite.failureCode === "OFFSITE_INSUFFICIENT_STORAGE"
                  ? "Free or expand off-site storage capacity, then retry off-site replication. The local encrypted backup remains available."
                  : "Check the approved off-site destination, permissions, capacity, and agent logs. The local encrypted backup remains available.",
            },
          ]
        : []),
    ]);
    return updated;
  } catch (error) {
    const classification = classifyBackupFailure(error);
    await prisma.backupJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errorCode: classification.errorCode,
      },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.failed",
        entityType: "BackupJob",
        entityId: job.id,
        contextJson: { type, safeDiagnosticCode: classification.errorCode },
      },
    });
    await queueBackupNotificationsSafely(actor.id, [
      {
        eventType: classification.eventType,
        backupJobId: job.id,
        failureReason: classification.failureReason,
        recommendedAction: classification.recommendedAction,
      },
    ]);
    throw error;
  }
}

export async function verifyBackup(actor: Actor, jobId: string) {
  await requirePermission(actor, "backup.manage");
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (!job.artifactName) throw new Error("Backup artifact is unavailable.");
  try {
    await agent("/v1/verify", {
      method: "POST",
      body: JSON.stringify({ artifactName: job.artifactName }),
    });
  } catch (error) {
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "backup.verification_failed",
          entityType: "BackupJob",
          entityId: job.id,
        },
      });
      await tx.backupJob.update({
        where: { id: job.id },
        data: { verificationStatus: "FAILED" },
      });
    });
    await queueBackupNotificationsSafely(actor.id, [
      {
        eventType: "VERIFICATION_FAILED",
        backupJobId: job.id,
        failureReason: "The encrypted backup could not be verified.",
        recommendedAction:
          "Create a new backup. If verification continues to fail, contact the platform administrator.",
      },
    ]);
    throw error;
  }
  const updated = await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.verified",
        entityType: "BackupJob",
        entityId: job.id,
      },
    });
    return tx.backupJob.update({
      where: { id: job.id },
      data: { status: "VERIFIED", verificationStatus: "PASSED", verifiedAt: new Date() },
    });
  });
  return updated;
}

export async function runRestoreDrill(
  actor: Actor,
  jobId: string,
  source: "local" | "offsite" = "local",
) {
  await requirePermission(actor, "backup.manage");
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (!job.artifactName) throw new Error("Backup artifact is unavailable.");
  const drill = await prisma.backupRestoreDrill.create({
    data: {
      backupJobId: job.id,
      status: "RUNNING",
      requestedByUserId: actor.id,
      startedAt: new Date(),
    },
  });
  try {
    await agent(source === "offsite" ? "/v1/offsite/drills" : "/v1/drills", {
      method: "POST",
      body: JSON.stringify({
        artifactName: job.artifactName,
        ...(source === "offsite" && job.checksumSha256
          ? { checksumSha256: job.checksumSha256 }
          : {}),
      }),
    });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "backup.restore_drill_passed",
          entityType: "BackupRestoreDrill",
          entityId: drill.id,
          contextJson: { source },
        },
      });
      return tx.backupRestoreDrill.update({
        where: { id: drill.id },
        data: {
          status: "PASSED",
          finishedAt: new Date(),
          result:
            source === "offsite"
              ? "Isolated restore drill passed using the verified off-site recovery point."
              : "Isolated restore drill passed.",
        },
      });
    });
    await queueBackupNotificationsSafely(actor.id, [
      { eventType: "RESTORE_DRILL_PASSED", backupDrillId: drill.id },
    ]);
    return updated;
  } catch (error) {
    const failureResult =
      "Isolated restoration drill failed. Review the drill reference and backup agent logs.";
    await prisma.$transaction(async (tx) => {
      await tx.backupRestoreDrill.update({
        where: { id: drill.id },
        data: { status: "FAILED", finishedAt: new Date(), result: failureResult },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "backup.restore_drill_failed",
          entityType: "BackupRestoreDrill",
          entityId: drill.id,
          contextJson: { source },
        },
      });
    });
    await queueBackupNotificationsSafely(actor.id, [
      {
        eventType: "RESTORE_DRILL_FAILED",
        backupDrillId: drill.id,
        failureReason: failureResult,
        recommendedAction:
          "Review the drill result and agent logs, then repeat the drill with a verified backup artifact.",
      },
    ]);
    throw error;
  }
}

export async function createSigningKeyBackup(actor: Actor) {
  await requirePermission(actor, "backup.manage");
  const result = (await (
    await agent("/v1/signing-key", { method: "POST", body: "{}" })
  ).json()) as {
    artifactName: string;
    checksumSha256: string;
    sizeBytes: number;
  };
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.signing_key_created",
      entityType: "SigningKey",
      contextJson: { artifactName: result.artifactName, checksum: result.checksumSha256 },
    },
  });
  return result;
}

export async function getBackupSchedule(actor: Actor) {
  await requirePermission(actor, "backup.view");
  return prisma.backupSchedule.findUnique({ where: { id: "default" } });
}

export async function updateBackupSchedule(
  actor: Actor,
  raw: { enabled: boolean; intervalHours: number; retentionDays: number },
) {
  await requirePermission(actor, "backup.manage");
  const intervalHours = Math.min(720, Math.max(1, Math.trunc(raw.intervalHours)));
  const retentionDays = Math.min(3650, Math.max(1, Math.trunc(raw.retentionDays)));
  const schedule = await prisma.backupSchedule.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      enabled: raw.enabled,
      intervalHours,
      retentionDays,
      offsitePath: null,
      nextRunAt: raw.enabled ? new Date(Date.now() + intervalHours * 3600_000) : null,
      updatedByUserId: actor.id,
    },
    update: {
      enabled: raw.enabled,
      intervalHours,
      retentionDays,
      offsitePath: null,
      nextRunAt: raw.enabled ? new Date(Date.now() + intervalHours * 3600_000) : null,
      updatedByUserId: actor.id,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.schedule_updated",
      entityType: "BackupSchedule",
      entityId: "default",
      contextJson: { enabled: schedule.enabled, intervalHours, retentionDays },
    },
  });
  return schedule;
}

export async function deleteBackupArtifact(actor: Actor, jobId: string) {
  await requirePermission(actor, "backup.manage");
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (job.artifactName) {
    await agent(`/v1/backups/${encodeURIComponent(job.artifactName)}`, { method: "DELETE" });
  }
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.deleted",
      entityType: "BackupJob",
      entityId: job.id,
    },
  });
  return prisma.backupJob.update({ where: { id: job.id }, data: { status: "DELETED" } });
}

export async function downloadBackup(actor: Actor, jobId: string) {
  await requirePermission(actor, "backup.download");
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (!job.artifactName) throw new Error("Backup artifact is unavailable.");
  return agent(`/v1/backups/${encodeURIComponent(job.artifactName)}`);
}

export async function importBackup(actor: Actor, file: File) {
  await requirePermission(actor, "backup.manage");
  if (!file.name.endsWith(".enc") || !file.size) throw new Error("Select a .enc backup archive.");
  const job = await prisma.backupJob.create({
    data: {
      type: "MANUAL",
      status: "RUNNING",
      requestedByUserId: actor.id,
      startedAt: new Date(),
    },
  });
  try {
    const response = await agent("/v1/import", {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "x-backup-filename": file.name.replace(/[^A-Za-z0-9_.-]/g, "_"),
      },
      body: Buffer.from(await file.arrayBuffer()),
    });
    const result = (await response.json()) as {
      artifactName: string;
      checksumSha256: string;
      sizeBytes: number;
    };
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.imported",
        entityType: "BackupJob",
        entityId: job.id,
        contextJson: { artifactName: result.artifactName, checksum: result.checksumSha256 },
      },
    });
    return prisma.backupJob.update({
      where: { id: job.id },
      data: {
        status: "VERIFIED",
        verificationStatus: "PASSED",
        artifactName: result.artifactName,
        checksumSha256: result.checksumSha256,
        sizeBytes: BigInt(result.sizeBytes),
        finishedAt: new Date(),
        verifiedAt: new Date(),
      },
    });
  } catch (error) {
    await prisma.backupJob.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), errorCode: "IMPORT_FAILED" },
    });
    throw error;
  }
}

export async function createBackupDownloadGrant(actor: Actor, jobId: string, password: string) {
  await requirePermission(actor, "backup.download");
  if (actor.role !== "ADMIN") throw new Error("Administrator access is required.");
  const authenticated = await authenticateWithPassword(
    prismaAuthenticationRepository,
    actor.email,
    password,
  );
  if (!authenticated || authenticated.id !== actor.id) {
    throw new Error("Recent authentication failed.");
  }
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (!job.artifactName || job.status === "DELETED")
    throw new Error("Backup artifact is unavailable.");
  const token = randomBytes(32).toString("base64url");
  const grant = await prisma.backupDownloadGrant.create({
    data: {
      tokenHash: createHash("sha256").update(token).digest("hex"),
      userId: actor.id,
      backupJobId: jobId,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    },
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.download_authorized",
      entityType: "BackupJob",
      entityId: jobId,
      contextJson: { grantId: grant.id, expiresInSeconds: 300 },
    },
  });
  return token;
}

export async function downloadBackupWithGrant(actor: Actor, jobId: string, token: string) {
  if (actor.role !== "ADMIN") throw new Error("Administrator access is required.");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const grant = await prisma.backupDownloadGrant.findUnique({ where: { tokenHash } });
  if (
    !grant ||
    grant.userId !== actor.id ||
    grant.backupJobId !== jobId ||
    grant.expiresAt <= new Date()
  ) {
    throw new Error("Download authorization is invalid or expired.");
  }
  await prisma.backupDownloadGrant.update({
    where: { id: grant.id },
    data: { usedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.downloaded",
      entityType: "BackupJob",
      entityId: jobId,
      contextJson: { grantId: grant.id },
    },
  });
  return downloadBackup(actor, jobId);
}
