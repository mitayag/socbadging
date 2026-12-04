import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { hash } from "argon2";

import type { Actor } from "@/modules/identity/types";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";
import { prisma } from "@/platform/db/prisma";

import { getBackupAgentReadiness } from "./backup-agent-client";
import { updateBackupNotificationSettings } from "./backup-notification-settings-service";
import { processBackupNotifications } from "./backup-notification-worker";
import { createBackup, runRestoreDrill } from "./backup-service";

const enabled =
  process.env.BACKUP_OFFSITE_OPERATIONAL_TEST === "true" &&
  Boolean(
    process.env.BACKUP_AGENT_URL &&
    process.env.BACKUP_MISSING_OFFSITE_AGENT_URL &&
    process.env.BACKUP_STORAGE_OFFSITE_AGENT_URL &&
    process.env.BACKUP_ARTIFACT_ROOT &&
    process.env.MAILPIT_API_URL,
  );
const password = "Task05-Operational-Password!2026";
const suffix = randomUUID();
const adminOneId = `task05-offsite-admin-${suffix}`;
const adminTwoId = `task05-storage-admin-${suffix}`;
const adminOneEmail = `${adminOneId}@example.test`;
const adminTwoEmail = `${adminTwoId}@example.test`;
const adminOne: Actor = {
  id: adminOneId,
  name: "Task05 Off-site Admin",
  email: adminOneEmail,
  role: "ADMIN",
};
const adminTwo: Actor = {
  id: adminTwoId,
  name: "Task05 Storage Admin",
  email: adminTwoEmail,
  role: "ADMIN",
};
const mainAgent = process.env.BACKUP_AGENT_URL ?? "";
const missingOffsiteAgent = process.env.BACKUP_MISSING_OFFSITE_AGENT_URL ?? "";
const storageOffsiteAgent = process.env.BACKUP_STORAGE_OFFSITE_AGENT_URL ?? "";
const artifactRoot = process.env.BACKUP_ARTIFACT_ROOT ?? "";
const mailpitApi = process.env.MAILPIT_API_URL ?? "";
const smtpHost = process.env.MAILPIT_SMTP_HOST ?? "127.0.0.1";
const smtpPort = Number(process.env.MAILPIT_SMTP_PORT ?? 1027);
let mainJobId = "";
let offsiteFailureNotificationCount = 0;
let readinessEvidence = { healthy: "", unavailable: "" };

async function clearMailpit() {
  if (mailpitApi) await fetch(`${mailpitApi}/api/v1/messages`, { method: "DELETE" });
}

async function mailpitMessages() {
  const response = await fetch(`${mailpitApi}/api/v1/messages`);
  const body = (await response.json()) as { messages: Array<{ ID: string; Subject: string }> };
  return body.messages;
}

async function messageText(id: string) {
  const response = await fetch(`${mailpitApi}/api/v1/message/${id}`);
  return (await response.json()) as { Subject: string; Text: string };
}

async function setRecipients(recipientUserIds: string[]) {
  await updateBackupNotificationSettings(adminOne, {
    enabled: true,
    notifyOnSuccess: true,
    notifyOnFailure: true,
    notifyOnVerificationFailure: true,
    notifyOnStorageWarning: true,
    notifyOnRestoreDrill: true,
    cooldownMinutes: 60,
    recipientUserIds,
  });
}

async function processMail() {
  const smtp = createSmtpTransport({
    host: smtpHost,
    port: smtpPort,
    secure: false,
    from: "HAU SOC Badging System <badges@example.edu>",
  });
  return processBackupNotifications(prisma, smtp, {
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
}

describe.skipIf(!enabled)("off-site operational integration", () => {
  beforeAll(async () => {
    await clearMailpit();
    for (const [id, name, email] of [
      [adminOneId, adminOne.name, adminOneEmail],
      [adminTwoId, adminTwo.name, adminTwoEmail],
    ] as const) {
      await prisma.user.create({
        data: {
          id,
          name,
          email,
          normalizedEmail: email,
          passwordHash: await hash(password, { type: 2 }),
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
    }
    await setRecipients([adminOneId]);
  });

  afterAll(async () => {
    process.env.BACKUP_AGENT_URL = mainAgent;
    await prisma.backupNotification.deleteMany({
      where: { recipientUserId: { in: [adminOneId, adminTwoId] } },
    });
    await prisma.backupDownloadGrant.deleteMany({
      where: { userId: { in: [adminOneId, adminTwoId] } },
    });
    await prisma.backupRestoreDrill.deleteMany({
      where: { requestedByUserId: { in: [adminOneId, adminTwoId] } },
    });
    await prisma.backupJob.deleteMany({
      where: { requestedByUserId: { in: [adminOneId, adminTwoId] } },
    });
    await prisma.auditLog.deleteMany({
      where: { actorUserId: { in: [adminOneId, adminTwoId] } },
    });
    await prisma.backupNotificationSettings.deleteMany({ where: { id: "default" } });
    await prisma.backupSchedule.deleteMany({ where: { id: "default" } });
    await prisma.user.deleteMany({ where: { id: { in: [adminOneId, adminTwoId] } } });
    await rm(join(artifactRoot, "corrupt-task05.enc"), { force: true });
    await clearMailpit();
  });

  it("reports the intended configured agent as ready and an unavailable agent accurately", async () => {
    const healthy = await getBackupAgentReadiness();
    expect(healthy).toMatchObject({
      status: "ready",
      reachable: true,
      checks: { offsite: "ready" },
    });
    process.env.BACKUP_AGENT_URL = "http://127.0.0.1:3998";
    const unavailable = await getBackupAgentReadiness();
    expect(unavailable).toEqual({ status: "unavailable", reachable: false });
    readinessEvidence = { healthy: healthy.status, unavailable: unavailable.status };
    process.env.BACKUP_AGENT_URL = mainAgent;
  });

  it("records verified off-site replication and queues an off-site drill outcome", async () => {
    const job = await createBackup(adminOne);
    mainJobId = job.id;
    expect(job.status).toBe("SUCCEEDED");
    const replication = await prisma.auditLog.findFirstOrThrow({
      where: { actorUserId: adminOneId, action: "backup.offsite_replicated", entityId: job.id },
    });
    expect(replication.contextJson).toMatchObject({
      status: expect.stringMatching(/replicated/),
      checksum: job.checksumSha256,
    });

    const drill = await runRestoreDrill(adminOne, job.id, "offsite");
    expect(drill.status).toBe("PASSED");
    expect(drill.result).toContain("off-site recovery point");
  });

  it("queues one off-site failure alert across repeated failures and completes all recovery alerts", async () => {
    process.env.BACKUP_AGENT_URL = missingOffsiteAgent;
    const first = await createBackup(adminOne);
    expect(first.status).toBe("SUCCEEDED");
    const failureAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        actorUserId: adminOneId,
        action: "backup.offsite_replication_failed",
        entityId: first.id,
      },
    });
    expect(failureAudit.contextJson).toMatchObject({
      failureCode: "OFFSITE_UNAVAILABLE",
    });

    await createBackup(adminOne);
    const offsiteNotifications = await prisma.backupNotification.findMany({
      where: { recipientUserId: adminOneId, eventType: "OFFSITE_REPLICATION_FAILED" },
    });
    expect(offsiteNotifications).toHaveLength(1);
    offsiteFailureNotificationCount = offsiteNotifications.length;

    await writeFile(join(artifactRoot, "corrupt-task05.enc"), "not-an-encrypted-archive", {
      mode: 0o600,
    });
    const corrupt = await prisma.backupJob.create({
      data: {
        type: "MANUAL",
        status: "SUCCEEDED",
        requestedByUserId: adminOneId,
        artifactName: "corrupt-task05.enc",
        checksumSha256: "e".repeat(64),
        sizeBytes: 25n,
      },
    });
    process.env.BACKUP_AGENT_URL = mainAgent;
    await expect(runRestoreDrill(adminOne, corrupt.id)).rejects.toThrow();
    const failedDrill = await prisma.backupRestoreDrill.findFirstOrThrow({
      where: { backupJobId: corrupt.id },
    });
    expect(failedDrill.status).toBe("FAILED");

    const result = await processMail();
    expect(result.processed).toBe(6);
    let messages = await mailpitMessages();
    for (let attempt = 0; attempt < 20 && messages.length < 6; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      messages = await mailpitMessages();
    }
    expect(messages).toHaveLength(6);
    const offsite = await messageText(
      messages.find(
        (message) => message.Subject === "HAU SOC Badging System – Backup Failure Alert",
      )!.ID,
    );
    expect(offsite.Text).toContain("Off-site destination is unavailable");
    expect(
      messages.filter(
        (message) => message.Subject === "HAU SOC Badging System – Backup Completed Successfully",
      ),
    ).toHaveLength(3);
    expect(
      messages.filter(
        (message) => message.Subject === "HAU SOC Badging System – Isolated Restore Drill Passed",
      ),
    ).toHaveLength(1);
    expect(
      messages.filter(
        (message) => message.Subject === "HAU SOC Badging System – Isolated Restore Drill Failed",
      ),
    ).toHaveLength(1);
  });

  it("reports and delivers insufficient off-site destination storage separately", async () => {
    await setRecipients([adminTwoId]);
    process.env.BACKUP_AGENT_URL = storageOffsiteAgent;
    const job = await createBackup(adminTwo);
    expect(job.status).toBe("SUCCEEDED");
    const failure = await prisma.backupNotification.findFirstOrThrow({
      where: {
        recipientUserId: adminTwoId,
        eventType: "OFFSITE_REPLICATION_FAILED",
      },
    });
    expect(failure.payloadJson).toMatchObject({
      failureReason: "Insufficient off-site storage capacity",
    });
    const result = await processMail();
    expect(result.processed).toBe(2);

    let messages = await mailpitMessages();
    for (let attempt = 0; attempt < 20 && messages.length < 8; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      messages = await mailpitMessages();
    }
    expect(messages).toHaveLength(8);
    const failures = messages.filter(
      (message) => message.Subject === "HAU SOC Badging System – Backup Failure Alert",
    );
    const texts = await Promise.all(failures.map((message) => messageText(message.ID)));
    expect(
      texts.some((message) => message.Text.includes("Insufficient off-site storage capacity")),
    ).toBe(true);
    const evidenceDirectory = process.env.BACKUP_EVIDENCE_DIR;
    if (evidenceDirectory) {
      const deliveryEvidence = {
        generatedAt: new Date().toISOString(),
        readiness: readinessEvidence,
        offsiteFailureNotificationCount,
        totalDeliveredMessages: messages.length,
        successfulBackupMessages: messages.filter(
          (message) => message.Subject === "HAU SOC Badging System – Backup Completed Successfully",
        ).length,
        offsiteUnavailableDelivered: texts.some((message) =>
          message.Text.includes("Off-site destination is unavailable"),
        ),
        insufficientOffsiteStorageDelivered: texts.some((message) =>
          message.Text.includes("Insufficient off-site storage capacity"),
        ),
        drillPassedDelivered: messages.some(
          (message) => message.Subject === "HAU SOC Badging System – Isolated Restore Drill Passed",
        ),
        drillFailedDelivered: messages.some(
          (message) => message.Subject === "HAU SOC Badging System – Isolated Restore Drill Failed",
        ),
      };
      await writeFile(
        join(evidenceDirectory, "notification-results.json"),
        `${JSON.stringify(deliveryEvidence, null, 2)}\n`,
        { mode: 0o600 },
      );
    }
    process.env.BACKUP_AGENT_URL = mainAgent;
    expect(mainJobId).toBeTruthy();
  });
});
