import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";

import { hash } from "argon2";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { createBackupDownloadGrant, downloadBackupWithGrant } from "./backup-service";

const PASSWORD = "Backup-Integration-Password!2026";
const BACKUP_AGENT_URL = "http://backup-agent.example.test";
const BACKUP_AGENT_TOKEN = "process-local-backup-agent-token";
const suffix = randomUUID();

const adminId = `backup-auth-admin-${suffix}`;
const otherAdminId = `backup-auth-other-admin-${suffix}`;
const facultyId = `backup-auth-faculty-${suffix}`;
const userIds = [adminId, otherAdminId, facultyId];

const availableJobId = `backup-auth-job-${suffix}`;
const otherJobId = `backup-auth-other-job-${suffix}`;
const unavailableJobId = `backup-auth-unavailable-job-${suffix}`;
const deletedJobId = `backup-auth-deleted-job-${suffix}`;
const jobIds = [availableJobId, otherJobId, unavailableJobId, deletedJobId];
const artifactName = `backup-auth-${suffix}.enc`;

let admin: Actor;
let otherAdmin: Actor;
let faculty: Actor;
const anonymousAuditIds: string[] = [];
const fetchMock = vi.fn<typeof fetch>();

async function createUser(
  id: string,
  name: string,
  role: "ADMIN" | "FACULTY",
  passwordHash: string,
) {
  const email = `${id}@example.test`;
  await prisma.user.create({
    data: {
      id,
      name,
      email,
      normalizedEmail: email,
      passwordHash,
      role,
      status: "ACTIVE",
    },
  });
  return { id, name, email, role } satisfies Actor;
}

async function createJob(
  id: string,
  status: "SUCCEEDED" | "DELETED",
  jobArtifactName: string | null,
) {
  await prisma.backupJob.create({
    data: {
      id,
      type: "MANUAL",
      status,
      artifactName: jobArtifactName,
      checksumSha256: jobArtifactName ? "a".repeat(64) : null,
      sizeBytes: jobArtifactName ? 128n : null,
      requestedByUserId: adminId,
    },
  });
}

async function findGrant(token: string) {
  return prisma.backupDownloadGrant.findUniqueOrThrow({
    where: { tokenHash: createHash("sha256").update(token).digest("hex") },
  });
}

beforeAll(async () => {
  vi.stubEnv("BACKUP_AGENT_URL", BACKUP_AGENT_URL);
  vi.stubEnv("BACKUP_AGENT_TOKEN", BACKUP_AGENT_TOKEN);
  vi.stubGlobal("fetch", fetchMock);

  const passwordHash = await hash(PASSWORD, { type: 2 });
  admin = await createUser(adminId, "Backup Authorization Admin", "ADMIN", passwordHash);
  otherAdmin = await createUser(
    otherAdminId,
    "Backup Authorization Other Admin",
    "ADMIN",
    passwordHash,
  );
  faculty = await createUser(facultyId, "Backup Authorization Faculty", "FACULTY", passwordHash);
  await prisma.facultyPermissionGrant.create({
    data: { userId: facultyId, permission: "backup.download", scope: "SCHOOL" },
  });

  await createJob(availableJobId, "SUCCEEDED", artifactName);
  await createJob(otherJobId, "SUCCEEDED", `other-${artifactName}`);
  await createJob(unavailableJobId, "SUCCEEDED", null);
  await createJob(deletedJobId, "DELETED", `deleted-${artifactName}`);
});

afterEach(() => {
  fetchMock.mockReset();
});

afterAll(async () => {
  try {
    await prisma.backupDownloadGrant.deleteMany({
      where: {
        OR: [{ userId: { in: userIds } }, { backupJobId: { in: jobIds } }],
      },
    });
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: userIds } },
          { entityType: "BackupJob", entityId: { in: jobIds } },
        ],
      },
    });
    if (anonymousAuditIds.length) {
      await prisma.auditLog.deleteMany({ where: { id: { in: anonymousAuditIds } } });
    }
    await prisma.facultyPermissionGrant.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.backupJob.deleteMany({ where: { id: { in: jobIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }
});

describe("backup download authorization", () => {
  it("rejects a grant when the current password is wrong", async () => {
    const grantsBefore = await prisma.backupDownloadGrant.count({
      where: { userId: adminId, backupJobId: availableJobId },
    });
    const authenticationStartedAt = new Date();

    await expect(
      createBackupDownloadGrant(admin, availableJobId, "definitely-not-the-current-password"),
    ).rejects.toThrow("Recent authentication failed.");

    const failedLoginAudits = await prisma.auditLog.findMany({
      where: {
        actorUserId: null,
        action: "AUTH_LOGIN_FAILED",
        entityType: "Authentication",
        entityId: null,
        createdAt: { gte: authenticationStartedAt },
      },
      select: { id: true },
      take: 10,
    });
    anonymousAuditIds.push(...failedLoginAudits.map((audit) => audit.id));
    expect(failedLoginAudits).toHaveLength(1);
    expect(
      await prisma.backupDownloadGrant.count({
        where: { userId: adminId, backupJobId: availableJobId },
      }),
    ).toBe(grantsBefore);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("denies grant creation and download to non-ADMIN actors", async () => {
    await expect(createBackupDownloadGrant(faculty, availableJobId, PASSWORD)).rejects.toThrow(
      "Administrator access is required.",
    );
    await expect(downloadBackupWithGrant(faculty, availableJobId, "not-a-grant")).rejects.toThrow(
      "Administrator access is required.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a hashed five-minute grant for a valid ADMIN", async () => {
    const before = Date.now();
    const token = await createBackupDownloadGrant(admin, availableJobId, PASSWORD);
    const after = Date.now();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const grant = await findGrant(token);
    expect(grant).toMatchObject({ userId: adminId, backupJobId: availableJobId, usedAt: null });
    expect(grant.tokenHash).not.toBe(token);
    expect(grant.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 5 * 60 * 1000);
    expect(grant.expiresAt.getTime()).toBeLessThanOrEqual(after + 5 * 60 * 1000);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        actorUserId: adminId,
        action: "backup.download_authorized",
        entityType: "BackupJob",
        entityId: availableJobId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(audit.contextJson).toEqual({ grantId: grant.id, expiresInSeconds: 300 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("denies a token presented by a different ADMIN", async () => {
    const token = await createBackupDownloadGrant(admin, availableJobId, PASSWORD);
    const grant = await findGrant(token);

    await expect(downloadBackupWithGrant(otherAdmin, availableJobId, token)).rejects.toThrow(
      "Download authorization is invalid or expired.",
    );

    expect((await findGrant(token)).usedAt).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: {
          actorUserId: otherAdminId,
          action: "backup.downloaded",
          entityType: "BackupJob",
          entityId: availableJobId,
        },
      }),
    ).toBe(0);
    expect(grant.usedAt).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("denies a token presented for a different backup job", async () => {
    const token = await createBackupDownloadGrant(admin, availableJobId, PASSWORD);

    await expect(downloadBackupWithGrant(admin, otherJobId, token)).rejects.toThrow(
      "Download authorization is invalid or expired.",
    );

    expect((await findGrant(token)).usedAt).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("denies an expired token", async () => {
    const token = await createBackupDownloadGrant(admin, availableJobId, PASSWORD);
    const grant = await findGrant(token);
    await prisma.backupDownloadGrant.update({
      where: { id: grant.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await expect(downloadBackupWithGrant(admin, availableJobId, token)).rejects.toThrow(
      "Download authorization is invalid or expired.",
    );

    expect((await findGrant(token)).usedAt).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("denies grants for unavailable and deleted artifacts", async () => {
    for (const jobId of [unavailableJobId, deletedJobId]) {
      await expect(createBackupDownloadGrant(admin, jobId, PASSWORD)).rejects.toThrow(
        "Backup artifact is unavailable.",
      );
    }

    expect(
      await prisma.backupDownloadGrant.count({
        where: { backupJobId: { in: [unavailableJobId, deletedJobId] } },
      }),
    ).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("downloads a valid grant through the agent, marks it used, and writes an audit", async () => {
    const token = await createBackupDownloadGrant(admin, availableJobId, PASSWORD);
    const grant = await findGrant(token);
    const agentResponse = new Response("encrypted-backup-response", {
      status: 200,
      headers: { "content-type": "application/octet-stream" },
    });
    fetchMock.mockResolvedValue(agentResponse);

    const response = await downloadBackupWithGrant(admin, availableJobId, token);

    expect(response).toBe(agentResponse);
    expect(await response.text()).toBe("encrypted-backup-response");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${BACKUP_AGENT_URL}/v1/backups/${encodeURIComponent(artifactName)}`,
      {
        signal: expect.any(AbortSignal),
        headers: {
          authorization: `Bearer ${BACKUP_AGENT_TOKEN}`,
          "content-type": "application/json",
        },
      },
    );
    expect((await findGrant(token)).usedAt).not.toBeNull();
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        actorUserId: adminId,
        action: "backup.downloaded",
        entityType: "BackupJob",
        entityId: availableJobId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(audit.contextJson).toEqual({ grantId: grant.id });
  });
});
