import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";

import { expireFacultySuspensionForUser } from "./faculty-suspension-expiration-service";
import { processFacultyNotifications } from "./faculty-notification-worker";
import { suspendFaculty } from "./faculty-lifecycle-service";

const smtpHost = process.env.MAILPIT_SMTP_HOST;
const mailpitApiUrl = process.env.MAILPIT_API_URL;
const mailpitEnabled = Boolean(smtpHost && mailpitApiUrl);
const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
let departmentId = "";
let admin: Actor;
let target: Actor;

async function clearMailpit() {
  await fetch(new URL("/api/v1/messages", mailpitApiUrl), { method: "DELETE" });
}

async function findMessage(subject: string) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const response = await fetch(new URL("/api/v1/messages", mailpitApiUrl));
    const body = (await response.json()) as {
      messages?: Array<{ ID: string; Subject: string }>;
    };
    const message = body.messages?.find((item) => item.Subject === subject);
    if (message) return message;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

describe.skipIf(!mailpitEnabled)("FR-S8-010 expiration Mailpit delivery", () => {
  beforeAll(async () => {
    const department = await prisma.department.create({
      data: {
        name: `S8J Mailpit Department ${suffix}`,
        normalizedName: `s8j mailpit department ${suffix}`,
      },
    });
    departmentId = department.id;
    const adminId = `s8j-mailpit-admin-${suffix}`;
    await prisma.user.create({
      data: {
        id: adminId,
        name: "S8J Mailpit Admin",
        email: `${adminId}@example.test`,
        normalizedEmail: `${adminId}@example.test`,
        passwordHash: "synthetic-password-hash",
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
    userIds.push(adminId);
    admin = {
      id: adminId,
      name: "S8J Mailpit Admin",
      email: `${adminId}@example.test`,
      role: "ADMIN",
    };
    const targetId = `s8j-mailpit-target-${suffix}`;
    await prisma.user.create({
      data: {
        id: targetId,
        name: "S8J Mailpit Target",
        email: `${targetId}@example.test`,
        normalizedEmail: `${targetId}@example.test`,
        passwordHash: "synthetic-password-hash",
        role: "FACULTY",
        status: "ACTIVE",
        facultyProfile: {
          create: { departmentId, employeeId: `S8J-MAILPIT-${suffix}` },
        },
      },
    });
    userIds.push(targetId);
    target = {
      id: targetId,
      name: "S8J Mailpit Target",
      email: `${targetId}@example.test`,
      role: "FACULTY",
    };
    await clearMailpit();
  });

  afterAll(async () => {
    await prisma.facultyNotification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.facultySuspensionHistory.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: userIds } }] },
    });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.department.deleteMany({ where: { id: departmentId } });
    await clearMailpit();
  });

  it("delivers the automatic restoration email through Mailpit with no confidential reason", async () => {
    const history = await suspendFaculty(admin, target.id, {
      reason: "Synthetic Mailpit suspension",
      remarks: "CONFIDENTIAL: never send this to the recipient.",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await prisma.facultySuspensionHistory.update({
      where: { id: history.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: true,
    });
    const transport = createSmtpTransport({
      host: smtpHost!,
      port: Number(process.env.MAILPIT_SMTP_PORT ?? 1025),
      secure: false,
      from: process.env.MAILPIT_SMTP_FROM ?? "HAU SOC Badging System <badges@example.test>",
    });
    const result = await processFacultyNotifications(prisma, transport, {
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
    expect(result.mailStatus).toBe("ready");
    const subject = "HAU SOC Digital Badging System – Account Access Restored";
    const message = await findMessage(subject);
    expect(message).not.toBeNull();
    const detailResponse = await fetch(
      new URL(`/api/v1/message/${encodeURIComponent(message!.ID)}`, mailpitApiUrl),
    );
    const detail = (await detailResponse.json()) as { Text?: string; HTML?: string };
    expect(detail.Text).toContain("has ended");
    expect(detail.Text).not.toContain("CONFIDENTIAL");
    expect(detail.HTML).not.toContain("CONFIDENTIAL");
    const notification = await prisma.facultyNotification.findFirstOrThrow({
      where: { userId: target.id, type: "EXPIRED" },
    });
    expect(notification.status).toBe("SENT");
    expect(notification.providerStatus).toBe("ACCEPTED");
  });
});
