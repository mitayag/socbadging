import { randomUUID } from "node:crypto";

import { hash } from "argon2";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authenticateWithPassword } from "@/modules/identity/services/authenticate";
import { prismaAuthenticationRepository } from "@/modules/identity/repositories/prisma-authentication-repository";
import { decryptSensitiveFacultyResetPayload } from "@/modules/notifications/services/sensitive-payload";
import type { DeliveryWorkerConfig } from "@/modules/notifications/services/delivery-worker";
import type { SmtpTransport } from "@/modules/notifications/services/smtp-client";
import type { RenderedEmail } from "@/modules/notifications/templates/template-utils";
import { prisma } from "@/platform/db/prisma";

import { resetFacultyAccess } from "./faculty-service";
import { processFacultyNotifications } from "./faculty-notification-worker";
import { resetStaffPassword } from "@/modules/identity/services/staff-password-recovery";

const suffix = randomUUID().slice(0, 8);
const adminId = `task10-admin-${suffix}`;
const ids = [adminId];
const permanentPassword = "PermanentPass!2026";
const newPermanentPassword = "ReplacementPass!2026";

const workerConfig: DeliveryWorkerConfig = {
  batchSize: 20,
  claimLeaseSeconds: 120,
  maxAttempts: 5,
  retryBaseDelaySeconds: 1,
  deliveryChannel: "mailpit",
  recipientPolicy: "local",
  externalEnabled: false,
  controlledAcceptanceOnly: false,
  allowlist: [],
};

type SentMail = { to: string; email: RenderedEmail };
const sent: SentMail[] = [];
let transientFailuresRemaining = 0;
const smtp: SmtpTransport = {
  async send(input) {
    if (transientFailuresRemaining > 0) {
      transientFailuresRemaining -= 1;
      throw Object.assign(new Error("temporary SMTP failure"), { code: "ETIMEDOUT" });
    }
    sent.push(input);
    return { messageId: `task10-${sent.length}` };
  },
};

async function createTarget(label: string, status: "ACTIVE" | "SUSPENDED" = "ACTIVE") {
  const id = `task10-${label}-${suffix}`;
  ids.push(id);
  await prisma.user.create({
    data: {
      id,
      name: `Task 10 ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: await hash(permanentPassword),
      role: "FACULTY",
      status,
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      firstLoginAt: new Date(),
      lastLoginAt: new Date(),
    },
  });
  return id;
}

beforeAll(async () => {
  await prisma.facultyNotification.deleteMany({ where: { type: "PASSWORD_RESET" } });
  await prisma.user.create({
    data: {
      id: adminId,
      name: "Task 10 Administrator",
      email: `${adminId}@example.test`,
      normalizedEmail: `${adminId}@example.test`,
      passwordHash: await hash(permanentPassword),
      role: "ADMIN",
      status: "ACTIVE",
    },
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: ids } }, { entityId: { in: ids } }] },
  });
  await prisma.facultyNotification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});

describe("automated faculty password reset delivery (MariaDB)", () => {
  it("queues encrypted credentials, revokes sessions, emails once, and supports replacement", async () => {
    const targetId = await createTarget("main");
    await prisma.session.create({
      data: {
        sessionToken: `task10-session-${suffix}`,
        userId: targetId,
        expires: new Date(Date.now() + 60_000),
      },
    });
    const result = await resetFacultyAccess(
      {
        id: adminId,
        name: "Task 10 Administrator",
        email: `${adminId}@example.test`,
        role: "ADMIN",
      },
      targetId,
    );
    expect(result.notificationStatus).toBe("PENDING");
    expect(result.sessionsInvalidated).toBe(1);

    const notification = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    expect(notification.type).toBe("PASSWORD_RESET");
    expect(notification.status).toBe("PENDING");
    expect(notification.payloadEncrypted).toBeTruthy();
    expect(JSON.stringify(notification.payloadJson)).not.toContain("temporary");
    const decrypted = decryptSensitiveFacultyResetPayload(notification.payloadEncrypted!);
    expect(decrypted.temporaryPassword.length).toBeGreaterThanOrEqual(20);
    expect(JSON.stringify(notification)).not.toContain(decrypted.temporaryPassword);
    expect(JSON.stringify(notification)).not.toContain(decrypted.resetToken);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: targetId } });
    expect(user.mustChangePassword).toBe(true);
    expect(user.temporaryPasswordExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(await prisma.session.count({ where: { userId: targetId } })).toBe(0);

    sent.length = 0;
    await processFacultyNotifications(prisma, smtp, workerConfig);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.email.subject).toBe("HAU SOC Badging System — Faculty Password Reset");
    expect(sent[0]!.email.text).toContain(decrypted.temporaryPassword);
    expect(sent[0]!.email.text).toContain(`/recover/${decrypted.resetToken}`);
    expect(sent[0]!.email.text).toContain(`Registered Username: ${user.email}`);

    const afterSend = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: notification.id },
    });
    expect(afterSend.status).toBe("SENT");
    expect(afterSend.payloadEncrypted).toBeNull();

    const temporaryActor = await authenticateWithPassword(
      prismaAuthenticationRepository,
      user.email,
      decrypted.temporaryPassword,
    );
    expect(temporaryActor).toMatchObject({ id: targetId, mustChangePassword: true });
    expect(
      await authenticateWithPassword(prismaAuthenticationRepository, user.email, permanentPassword),
    ).toBeNull();

    await resetStaffPassword(decrypted.resetToken, newPermanentPassword);
    const replaced = await prisma.user.findUniqueOrThrow({ where: { id: targetId } });
    expect(replaced.mustChangePassword).toBe(false);
    expect(replaced.temporaryPasswordExpiresAt).toBeNull();
    expect(
      await authenticateWithPassword(
        prismaAuthenticationRepository,
        user.email,
        decrypted.temporaryPassword,
      ),
    ).toBeNull();
    expect(
      await authenticateWithPassword(
        prismaAuthenticationRepository,
        user.email,
        newPermanentPassword,
      ),
    ).toMatchObject({ id: targetId, mustChangePassword: false });
    await expect(resetStaffPassword(decrypted.resetToken, "AnotherPass!2026")).rejects.toBeTruthy();
  });

  it("never delivers superseded credentials after a newer reset", async () => {
    const targetId = await createTarget("superseded");
    const actor = {
      id: adminId,
      name: "Task 10 Administrator",
      email: `${adminId}@example.test`,
      role: "ADMIN" as const,
    };
    const first = await resetFacultyAccess(actor, targetId);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await resetFacultyAccess(actor, targetId);
    const firstRow = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: first.notificationId },
    });
    const secondRow = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: second.notificationId },
    });
    const firstPayload = decryptSensitiveFacultyResetPayload(firstRow.payloadEncrypted!);
    const secondPayload = decryptSensitiveFacultyResetPayload(secondRow.payloadEncrypted!);

    sent.length = 0;
    await processFacultyNotifications(prisma, smtp, workerConfig);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.email.text).toContain(secondPayload.temporaryPassword);
    expect(sent[0]!.email.text).not.toContain(firstPayload.temporaryPassword);

    const failed = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: first.notificationId },
    });
    expect(failed.status).toBe("FAILED");
    expect(failed.safeDiagnosticCode).toBe("RESET_CREDENTIALS_SUPERSEDED");
    expect(failed.payloadEncrypted).toBeNull();
    expect(
      await prisma.passwordResetToken.count({ where: { userId: targetId, usedAt: null } }),
    ).toBe(1);
  });

  it("serializes concurrent resets so only the latest generation remains valid", async () => {
    const targetId = await createTarget("concurrent");
    const actor = {
      id: adminId,
      name: "Task 10 Administrator",
      email: `${adminId}@example.test`,
      role: "ADMIN" as const,
    };
    await Promise.all([
      resetFacultyAccess(actor, targetId),
      resetFacultyAccess(actor, targetId),
      resetFacultyAccess(actor, targetId),
    ]);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: targetId } });
    expect(user.passwordResetGeneration).toBe(3);
    expect(
      await prisma.passwordResetToken.count({ where: { userId: targetId, usedAt: null } }),
    ).toBe(1);
    const notifications = await prisma.facultyNotification.findMany({
      where: { userId: targetId, type: "PASSWORD_RESET" },
      orderBy: { createdAt: "asc" },
    });
    expect(notifications).toHaveLength(3);
    const payloads = notifications.map((row) =>
      decryptSensitiveFacultyResetPayload(row.payloadEncrypted!),
    );
    sent.length = 0;
    await processFacultyNotifications(prisma, smtp, workerConfig);
    expect(sent).toHaveLength(1);
    const latest = payloads.sort((a, b) => b.generation - a.generation)[0]!;
    expect(sent[0]!.email.text).toContain(latest.temporaryPassword);
  });

  it("retries a temporary SMTP failure without generating a new credential", async () => {
    const targetId = await createTarget("retry");
    const actor = {
      id: adminId,
      name: "Task 10 Administrator",
      email: `${adminId}@example.test`,
      role: "ADMIN" as const,
    };
    const result = await resetFacultyAccess(actor, targetId);
    const before = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    const payload = decryptSensitiveFacultyResetPayload(before.payloadEncrypted!);
    const generation = (await prisma.user.findUniqueOrThrow({ where: { id: targetId } }))
      .passwordResetGeneration;

    transientFailuresRemaining = 1;
    sent.length = 0;
    await processFacultyNotifications(prisma, smtp, workerConfig);
    expect(sent).toHaveLength(0);
    const scheduled = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    expect(scheduled.status).toBe("RETRY_SCHEDULED");
    expect(scheduled.payloadEncrypted).toBe(before.payloadEncrypted);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: targetId } })).passwordResetGeneration,
    ).toBe(generation);

    await processFacultyNotifications(prisma, smtp, workerConfig, new Date(Date.now() + 10_000));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.email.text).toContain(payload.temporaryPassword);
    const delivered = await prisma.facultyNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
    });
    expect(delivered.status).toBe("SENT");
    expect(delivered.payloadEncrypted).toBeNull();
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: targetId } })).passwordResetGeneration,
    ).toBe(generation);
    transientFailuresRemaining = 0;
  });

  it("rejects suspended and non-activated accounts without changing them", async () => {
    const suspendedId = await createTarget("suspended", "SUSPENDED");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: suspendedId } });
    await expect(
      resetFacultyAccess(
        {
          id: adminId,
          name: "Task 10 Administrator",
          email: `${adminId}@example.test`,
          role: "ADMIN",
        },
        suspendedId,
      ),
    ).rejects.toThrow(/active/i);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: suspendedId } });
    expect(after.status).toBe("SUSPENDED");
    expect(after.passwordHash).toBe(before.passwordHash);
  });
});
