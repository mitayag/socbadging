import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";

import { hash } from "argon2";

import type { Actor } from "@/modules/identity/types";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";
import { prisma } from "@/platform/db/prisma";

import { backupAgentRequest, getBackupAgentReadiness } from "./backup-agent-client";
import { updateBackupNotificationSettings } from "./backup-notification-settings-service";
import { processBackupNotifications } from "./backup-notification-worker";
import {
  createBackup,
  createBackupDownloadGrant,
  downloadBackupWithGrant,
  runRestoreDrill,
  verifyBackup,
} from "./backup-service";
import { processBackupSchedule } from "./backup-worker";

const enabled =
  process.env.BACKUP_OPERATIONAL_TEST === "true" &&
  Boolean(process.env.BACKUP_AGENT_URL && process.env.MAILPIT_API_URL);
const password = "Task04-Operational-Password!2026";
const adminId = `task04-operational-admin-${randomUUID()}`;
const adminEmail = `${adminId}@example.test`;
const admin: Actor = {
  id: adminId,
  name: "Task04 Operational Admin",
  email: adminEmail,
  role: "ADMIN",
};
const agentUrl = process.env.BACKUP_AGENT_URL ?? "";
const failureAgentUrl = process.env.BACKUP_FAILURE_AGENT_URL ?? agentUrl;
const storageAgentUrl = process.env.BACKUP_STORAGE_AGENT_URL ?? agentUrl;
const mailpitApi = process.env.MAILPIT_API_URL ?? "";
const smtpHost = process.env.MAILPIT_SMTP_HOST ?? "127.0.0.1";
const smtpPort = Number(process.env.MAILPIT_SMTP_PORT ?? 1025);
let manualJobId = "";

async function clearMailpit() {
  if (mailpitApi) await fetch(`${mailpitApi}/api/v1/messages`, { method: "DELETE" });
}

async function latestJob() {
  return prisma.backupJob.findFirstOrThrow({
    where: { requestedByUserId: adminId },
    orderBy: { createdAt: "desc" },
  });
}

async function mailpitMessages() {
  const response = await fetch(`${mailpitApi}/api/v1/messages`);
  const body = (await response.json()) as {
    messages: Array<{ ID: string; Subject: string }>;
  };
  return body.messages;
}

describe.skipIf(!enabled)("backup agent operational readiness", () => {
  beforeAll(async () => {
    await clearMailpit();
    await prisma.user.create({
      data: {
        id: adminId,
        name: admin.name,
        email: adminEmail,
        normalizedEmail: adminEmail,
        passwordHash: await hash(password, { type: 2 }),
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
    await updateBackupNotificationSettings(admin, {
      enabled: true,
      notifyOnSuccess: true,
      notifyOnFailure: true,
      notifyOnVerificationFailure: true,
      notifyOnStorageWarning: true,
      notifyOnRestoreDrill: true,
      cooldownMinutes: 60,
      recipientUserIds: [adminId],
    });
  });

  afterAll(async () => {
    process.env.BACKUP_AGENT_URL = agentUrl;
    await prisma.backupNotification.deleteMany({ where: { recipientUserId: adminId } });
    await prisma.backupDownloadGrant.deleteMany({ where: { userId: adminId } });
    await prisma.backupRestoreDrill.deleteMany({ where: { requestedByUserId: adminId } });
    await prisma.backupJob.deleteMany({ where: { requestedByUserId: adminId } });
    await prisma.auditLog.deleteMany({ where: { actorUserId: adminId } });
    await prisma.backupNotificationSettings.deleteMany({ where: { id: "default" } });
    await prisma.backupSchedule.deleteMany({ where: { id: "default" } });
    await prisma.user.deleteMany({ where: { id: adminId } });
    await clearMailpit();
  });

  it("creates, verifies, and downloads an encrypted backup through the application", async () => {
    await expect(getBackupAgentReadiness()).resolves.toMatchObject({
      status: "ready",
      reachable: true,
    });
    const job = await createBackup(admin);
    manualJobId = job.id;
    expect(job.status).toBe("SUCCEEDED");
    expect(job.artifactName).toMatch(/\.enc$/);
    expect(job.checksumSha256).toMatch(/^[a-f0-9]{64}$/);

    const verified = await verifyBackup(admin, job.id);
    expect(verified.status).toBe("VERIFIED");
    expect(verified.verificationStatus).toBe("PASSED");

    await expect(createBackupDownloadGrant(admin, job.id, "wrong-password")).rejects.toThrow(
      "Recent authentication failed.",
    );
    const token = await createBackupDownloadGrant(admin, job.id, password);
    const response = await downloadBackupWithGrant(admin, job.id, token);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 8).toString()).toBe("S8JGCM1\n");
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(job.checksumSha256);
  });

  it("executes a scheduled backup and preserves a recent artifact within retention", async () => {
    await prisma.backupSchedule.create({
      data: {
        id: "default",
        enabled: true,
        intervalHours: 24,
        retentionDays: 30,
        nextRunAt: new Date(Date.now() - 1000),
        updatedByUserId: adminId,
      },
    });
    const result = await processBackupSchedule(prisma, new Date());
    expect(result.processed).toBe(1);
    const job = await prisma.backupJob.findFirstOrThrow({
      where: { type: "SCHEDULED", requestedByUserId: adminId },
    });
    expect(job.status).toBe("SUCCEEDED");
    expect(job.artifactName).toBeTruthy();
    const verification = await backupAgentRequest("/v1/verify", {
      method: "POST",
      body: JSON.stringify({ artifactName: job.artifactName }),
    });
    expect((await verification.json()).verified).toBe(true);
    expect((await prisma.backupJob.findUniqueOrThrow({ where: { id: job.id } })).status).not.toBe(
      "DELETED",
    );
  });

  it("runs an isolated restoration drill against the disposable target", async () => {
    const result = await runRestoreDrill(admin, manualJobId);
    expect(result.status).toBe("PASSED");
    expect(result.result).toBe("Isolated restore drill passed.");
  });

  it("rejects concurrent agent backup requests", async () => {
    const results = await Promise.allSettled([
      backupAgentRequest("/v1/backups", { method: "POST", body: "{}" }),
      backupAgentRequest("/v1/backups", { method: "POST", body: "{}" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    expect(String(rejected && "reason" in rejected ? rejected.reason : "")).toContain(
      "Another backup is already running",
    );
  });

  it("records generic, agent-unavailable, and storage failures without false success", async () => {
    process.env.BACKUP_AGENT_URL = failureAgentUrl;
    await expect(createBackup(admin)).rejects.toThrow();
    expect(await latestJob()).toMatchObject({ status: "FAILED", errorCode: "BACKUP_FAILED" });

    process.env.BACKUP_AGENT_URL = "http://127.0.0.1:3999";
    await expect(createBackup(admin)).rejects.toThrow();
    expect(await latestJob()).toMatchObject({ status: "FAILED", errorCode: "BACKUP_FAILED" });

    process.env.BACKUP_AGENT_URL = storageAgentUrl;
    await expect(createBackup(admin)).rejects.toThrow("Insufficient backup storage capacity");
    expect(await latestJob()).toMatchObject({
      status: "FAILED",
      errorCode: "INSUFFICIENT_STORAGE",
    });
    process.env.BACKUP_AGENT_URL = agentUrl;
  });

  it("records and queues a failed isolated restoration drill", async () => {
    const corrupt = await prisma.backupJob.create({
      data: {
        type: "MANUAL",
        status: "SUCCEEDED",
        requestedByUserId: adminId,
        artifactName: "corrupt-task04.enc",
        checksumSha256: "d".repeat(64),
        sizeBytes: 32n,
      },
    });
    await expect(runRestoreDrill(admin, corrupt.id)).rejects.toThrow();
    const drill = await prisma.backupRestoreDrill.findFirstOrThrow({
      where: { backupJobId: corrupt.id },
    });
    expect(drill.status).toBe("FAILED");
    expect(drill.result).toContain("Isolated restoration drill failed");
    expect(drill.result).not.toContain("decrypt");
  });

  it("delivers success, failure, agent, storage, and drill alerts through actual SMTP", async () => {
    const pending = await prisma.backupNotification.count({
      where: { recipientUserId: adminId, status: "PENDING" },
    });
    expect(pending).toBe(7);
    const smtp = createSmtpTransport({
      host: smtpHost,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging System <badges@example.edu>",
    });
    const result = await processBackupNotifications(prisma, smtp, {
      batchSize: 50,
      claimLeaseSeconds: 120,
      maxAttempts: 3,
      retryBaseDelaySeconds: 1,
      deliveryChannel: "mailpit",
      recipientPolicy: "local",
      externalEnabled: true,
      controlledAcceptanceOnly: false,
      allowlist: [],
    });
    expect(result.processed).toBe(7);

    let messages = await mailpitMessages();
    for (let attempt = 0; attempt < 20 && messages.length < 7; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      messages = await mailpitMessages();
    }
    const subjects = messages.map((message) => message.Subject);
    expect(
      subjects.filter(
        (subject) => subject === "HAU SOC Badging System – Backup Completed Successfully",
      ),
    ).toHaveLength(2);
    expect(
      subjects.filter((subject) => subject === "HAU SOC Badging System – Backup Failure Alert"),
    ).toHaveLength(3);
    expect(
      subjects.filter(
        (subject) => subject === "HAU SOC Badging System – Isolated Restore Drill Passed",
      ),
    ).toHaveLength(1);
    expect(
      subjects.filter(
        (subject) => subject === "HAU SOC Badging System – Isolated Restore Drill Failed",
      ),
    ).toHaveLength(1);

    const failureMessages = messages.filter(
      (message) => message.Subject === "HAU SOC Badging System – Backup Failure Alert",
    );
    const bodies = await Promise.all(
      failureMessages.map(async (message) => {
        const response = await fetch(`${mailpitApi}/api/v1/message/${message.ID}`);
        return ((await response.json()) as { Text: string }).Text;
      }),
    );
    expect(bodies.some((body) => body.includes("Insufficient backup storage"))).toBe(true);
  });
});
