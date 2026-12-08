import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { decryptSensitiveFacultyResetPayload } from "@/modules/notifications/services/sensitive-payload";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";
import { prisma } from "@/platform/db/prisma";

import { resetFacultyAccess } from "./faculty-service";
import { processFacultyNotifications } from "./faculty-notification-worker";

const smtpHost = process.env.MAILPIT_SMTP_HOST;
const apiUrl = process.env.MAILPIT_API_URL;
const enabled = Boolean(smtpHost && apiUrl);
const suffix = randomUUID().slice(0, 8);
const canonical = "https://socbadging.hausoc.org";
const previousAppUrl = process.env.APP_URL;
const userIds: string[] = [];
let adminId = "";

async function clearMailpit() {
  if (apiUrl) await fetch(`${apiUrl}/api/v1/messages`, { method: "DELETE" });
}

async function findMessage(subject: string) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${apiUrl}/api/v1/messages`);
    const body = (await response.json()) as {
      messages?: Array<{ ID: string; Subject: string }>;
    };
    const message = body.messages?.find((item) => item.Subject === subject);
    if (message) return message;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

describe.skipIf(!enabled)("Task 10 faculty password-reset Mailpit delivery", () => {
  beforeAll(async () => {
    process.env.APP_URL = canonical;
    adminId = `task10-mailpit-admin-${suffix}`;
    userIds.push(adminId);
    await prisma.user.create({
      data: {
        id: adminId,
        name: "Task 10 Mailpit Admin",
        email: `${adminId}@example.test`,
        normalizedEmail: `${adminId}@example.test`,
        passwordHash: "synthetic-password-hash",
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
    await clearMailpit();
  });

  afterAll(async () => {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    await prisma.facultyNotification.deleteMany({
      where: { OR: [{ userId: { in: userIds } }, { createdByUserId: { in: userIds } }] },
    });
    await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: userIds } }] },
    });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await clearMailpit();
  });

  it("delivers the generated temporary password and replacement link through Mailpit", async () => {
    const targetId = `task10-mailpit-target-${suffix}`;
    userIds.push(targetId);
    await prisma.user.create({
      data: {
        id: targetId,
        name: "Task 10 Mailpit Faculty",
        email: `${targetId}@example.test`,
        normalizedEmail: `${targetId}@example.test`,
        passwordHash: "synthetic-password-hash",
        role: "FACULTY",
        status: "ACTIVE",
        loginStatus: "PREVIOUSLY_LOGGED_IN",
        firstLoginAt: new Date(),
      },
    });
    const result = await resetFacultyAccess(
      {
        id: adminId,
        name: "Task 10 Mailpit Admin",
        email: `${adminId}@example.test`,
        role: "ADMIN",
      },
      targetId,
    );
    const notification = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    const payload = decryptSensitiveFacultyResetPayload(notification.payloadEncrypted!);

    const transport = createSmtpTransport({
      host: smtpHost!,
      port: Number(process.env.MAILPIT_SMTP_PORT ?? 1025),
      secure: false,
      from: process.env.MAILPIT_SMTP_FROM ?? "HAU SOC Badging System <badges@example.test>",
    });
    const worker = await processFacultyNotifications(prisma, transport, {
      batchSize: 100,
      claimLeaseSeconds: 120,
      maxAttempts: 3,
      retryBaseDelaySeconds: 60,
      deliveryChannel: "mailpit",
      recipientPolicy: "local",
      externalEnabled: false,
      controlledAcceptanceOnly: false,
      allowlist: [],
    });
    expect(worker.mailStatus).toBe("ready");

    const message = await findMessage("HAU SOC Badging System — Faculty Password Reset");
    expect(message).not.toBeNull();
    const detailResponse = await fetch(
      `${apiUrl}/api/v1/message/${encodeURIComponent(message!.ID)}`,
    );
    const detail = (await detailResponse.json()) as { Text?: string; HTML?: string };
    const text = detail.Text ?? "";
    const html = detail.HTML ?? "";
    expect(text).toContain(payload.temporaryPassword);
    expect(text).toContain(`Registered Username: ${targetId}@example.test`);
    expect(text).toContain("Philippine time");
    expect(text).toContain(`${canonical}/recover/${payload.resetToken}`);
    expect(text).toContain(
      "Having trouble opening the button? Copy the complete address below and paste it into your browser's address bar.",
    );
    expect(html).toContain('data-direct-url-fallback="true"');
    expect(html).toContain('alt="Holy Angel University School of Computing logo"');
    expect(html).toContain(
      payload.temporaryPassword
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;"),
    );
    expect(`${text}${html}`).not.toContain("localhost");

    const delivered = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    expect(delivered.status).toBe("SENT");
    expect(delivered.providerStatus).toBe("ACCEPTED");
    expect(delivered.payloadEncrypted).toBeNull();
  });
});
