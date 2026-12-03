import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { requirePermission } from "@/modules/access/services/faculty-permission-service";
import { authenticateWithPassword } from "@/modules/identity/services/authenticate";
import { prismaAuthenticationRepository } from "@/modules/identity/repositories/prisma-authentication-repository";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

function agentConfig() {
  const token = process.env.BACKUP_AGENT_TOKEN;
  if (!token) throw new Error("Backup agent is not configured.");
  return {
    url: (process.env.BACKUP_AGENT_URL ?? "http://127.0.0.1:3200").replace(/\/$/, ""),
    token,
  };
}

async function agent(path: string, init: RequestInit = {}) {
  const config = agentConfig();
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
    };
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.created",
        entityType: "BackupJob",
        entityId: job.id,
        contextJson: { type, artifactName: result.artifactName, checksum: result.checksumSha256 },
      },
    });
    return prisma.backupJob.update({
      where: { id: job.id },
      data: {
        status: "SUCCEEDED",
        artifactName: result.artifactName,
        checksumSha256: result.checksumSha256,
        sizeBytes: BigInt(result.sizeBytes),
        finishedAt: new Date(),
      },
    });
  } catch (error) {
    await prisma.backupJob.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), errorCode: "BACKUP_FAILED" },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.failed",
        entityType: "BackupJob",
        entityId: job.id,
        contextJson: { type },
      },
    });
    throw error;
  }
}

export async function verifyBackup(actor: Actor, jobId: string) {
  await requirePermission(actor, "backup.manage");
  const job = await prisma.backupJob.findUniqueOrThrow({ where: { id: jobId } });
  if (!job.artifactName) throw new Error("Backup artifact is unavailable.");
  await agent("/v1/verify", {
    method: "POST",
    body: JSON.stringify({ artifactName: job.artifactName }),
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "backup.verified",
      entityType: "BackupJob",
      entityId: job.id,
    },
  });
  return prisma.backupJob.update({
    where: { id: job.id },
    data: { status: "VERIFIED", verifiedAt: new Date() },
  });
}

export async function runRestoreDrill(actor: Actor, jobId: string) {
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
    await agent("/v1/drills", {
      method: "POST",
      body: JSON.stringify({ artifactName: job.artifactName }),
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.restore_drill_passed",
        entityType: "BackupRestoreDrill",
        entityId: drill.id,
      },
    });
    return prisma.backupRestoreDrill.update({
      where: { id: drill.id },
      data: { status: "PASSED", finishedAt: new Date(), result: "Isolated restore drill passed." },
    });
  } catch (error) {
    await prisma.backupRestoreDrill.update({
      where: { id: drill.id },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        result: error instanceof Error ? error.message.slice(0, 2000) : "Restore drill failed.",
      },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.restore_drill_failed",
        entityType: "BackupRestoreDrill",
        entityId: drill.id,
      },
    });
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
  raw: { enabled: boolean; intervalHours: number; retentionDays: number; offsitePath?: string },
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
      offsitePath: raw.offsitePath?.trim() || null,
      nextRunAt: raw.enabled ? new Date(Date.now() + intervalHours * 3600_000) : null,
      updatedByUserId: actor.id,
    },
    update: {
      enabled: raw.enabled,
      intervalHours,
      retentionDays,
      offsitePath: raw.offsitePath?.trim() || null,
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
    const config = agentConfig();
    const response = await fetch(`${config.url}/v1/import`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.token}`,
        "x-backup-filename": file.name.replace(/[^A-Za-z0-9_.-]/g, "_"),
      },
      body: Buffer.from(await file.arrayBuffer()),
    });
    if (!response.ok) throw new Error("Backup import failed.");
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
