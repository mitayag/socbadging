import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import type { Actor } from "@/modules/identity/types";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";
import { prisma } from "@/platform/db/prisma";

import { queueBackupNotification } from "./backup-notification-queue";
import { updateBackupNotificationSettings } from "./backup-notification-settings-service";
import { processBackupNotifications } from "./backup-notification-worker";

const smtpHost = process.env.MAILPIT_SMTP_HOST;
const smtpPort = Number(process.env.MAILPIT_SMTP_PORT ?? 1025);
const apiUrl = process.env.MAILPIT_API_URL;
const enabled = Boolean(smtpHost && apiUrl);
const suffix = randomUUID();
const adminId = `backup-mailpit-admin-${suffix}`;
const adminEmail = `${adminId}@example.test`;
const admin: Actor = { id: adminId, name: "Mailpit Admin", email: adminEmail, role: "ADMIN" };

async function clearMailpit() {
  if (apiUrl) await fetch(`${apiUrl}/api/v1/messages`, { method: "DELETE" });
}

async function messageText(id: string) {
  const response = await fetch(`${apiUrl}/api/v1/message/${id}`);
  if (!response.ok) throw new Error("Mailpit message unavailable.");
  return (await response.json()) as { Subject: string; Text: string };
}

describe.skipIf(!enabled)("backup notification Mailpit delivery", () => {
  beforeAll(async () => {
    await clearMailpit();
    await prisma.user.create({
      data: {
        id: adminId,
        name: admin.name,
        email: adminEmail,
        normalizedEmail: adminEmail,
        passwordHash: "integration-test-only",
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

  afterEach(async () => {
    await prisma.backupNotification.deleteMany({ where: { recipientUserId: adminId } });
    await prisma.backupJob.deleteMany({ where: { requestedByUserId: adminId } });
    await prisma.auditLog.deleteMany({ where: { actorUserId: adminId } });
    await clearMailpit();
  });

  afterAll(async () => {
    await prisma.backupNotificationSettings.deleteMany({ where: { id: "default" } });
    await prisma.user.deleteMany({ where: { id: adminId } });
  });

  it("delivers a queued success alert through SMTP and records acceptance", async () => {
    const job = await prisma.backupJob.create({
      data: {
        type: "MANUAL",
        status: "SUCCEEDED",
        requestedByUserId: adminId,
        startedAt: new Date(),
        finishedAt: new Date(),
        artifactName: `mailpit-${suffix}.enc`,
        checksumSha256: "c".repeat(64),
        sizeBytes: 512n,
      },
    });
    const queued = await prisma.$transaction((tx) =>
      queueBackupNotification(tx, { eventType: "BACKUP_SUCCEEDED", backupJobId: job.id }),
    );
    const smtp = createSmtpTransport({
      host: smtpHost!,
      port: smtpPort,
      secure: false,
      from: "HAU SOC Badging System <badges@example.edu>",
      connectionTimeoutMs: 5000,
      greetingTimeoutMs: 5000,
      socketTimeoutMs: 5000,
    });

    const result = await processBackupNotifications(prisma, smtp, {
      batchSize: 5,
      claimLeaseSeconds: 120,
      maxAttempts: 3,
      retryBaseDelaySeconds: 1,
      deliveryChannel: "mailpit",
      recipientPolicy: "local",
      externalEnabled: true,
      controlledAcceptanceOnly: false,
      allowlist: [],
    });
    expect(result.processed).toBe(1);

    const row = await prisma.backupNotification.findUniqueOrThrow({
      where: { id: queued.notificationIds[0]! },
    });
    expect(row.status).toBe("SENT");
    expect(row.providerMessageId).toBeTruthy();

    let messages: Array<{ ID: string }> = [];
    for (let attempt = 0; attempt < 20 && !messages.length; attempt += 1) {
      const response = await fetch(`${apiUrl}/api/v1/messages`);
      const body = (await response.json()) as { messages: Array<{ ID: string }> };
      messages = body.messages;
      if (!messages.length) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(messages).toHaveLength(1);
    const message = await messageText(messages[0]!.ID);
    expect(message.Subject).toBe("HAU SOC Badging System – Backup Completed Successfully");
    expect(message.Text).toContain("Backup completed successfully");
    expect(message.Text).toContain("Backup & Restore");
  });
});
