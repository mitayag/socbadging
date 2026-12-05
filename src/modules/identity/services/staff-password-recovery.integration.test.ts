import { randomUUID } from "node:crypto";

import { hash, verify } from "argon2";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { POST as login } from "@/app/api/auth/login/route";
import { prisma } from "@/platform/db/prisma";

import {
  getStaffPasswordResetInfo,
  requestStaffPasswordRecovery,
  resetStaffPassword,
  StaffPasswordRecoveryError,
} from "./staff-password-recovery";

const suffix = randomUUID().slice(0, 8);
const facultyId = `v113-staff-faculty-${suffix}`;
const adminId = `v113-staff-admin-${suffix}`;
const facultyEmail = `${facultyId}@example.test`;
const adminEmail = `${adminId}@example.test`;
const originalPassword = "Original-Staff-Password!2026";
const appUrl = "https://socbadging.hausoc.org";
const previousAppUrl = process.env.APP_URL;

async function loginAs(email: string, password: string) {
  return login(
    new Request(`${appUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: new URL(appUrl).origin },
      body: JSON.stringify({ email, password, portal: "staff" }),
    }),
  );
}

describe("staff password recovery with MariaDB", () => {
  beforeAll(async () => {
    process.env.APP_URL = appUrl;
    await prisma.user.createMany({
      data: [
        {
          id: facultyId,
          name: "Recovery Faculty",
          email: facultyEmail,
          normalizedEmail: facultyEmail,
          passwordHash: await hash(originalPassword, { type: 2 }),
          role: "FACULTY",
          status: "ACTIVE",
        },
        {
          id: adminId,
          name: "Recovery Administrator",
          email: adminEmail,
          normalizedEmail: adminEmail,
          passwordHash: await hash(originalPassword, { type: 2 }),
          role: "ADMIN",
          status: "ACTIVE",
        },
      ],
    });
  });

  beforeEach(async () => {
    await prisma.user.update({
      where: { id: facultyId },
      data: { status: "ACTIVE", deletedAt: null },
    });
  });

  afterAll(async () => {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    await prisma.session.deleteMany({ where: { userId: { in: [facultyId, adminId] } } });
    await prisma.passwordResetToken.deleteMany({ where: { userId: { in: [facultyId, adminId] } } });
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorUserId: { in: [facultyId, adminId] } },
          { entityId: { in: [facultyId, adminId] } },
        ],
      },
    });
    await prisma.user.deleteMany({ where: { id: { in: [facultyId, adminId] } } });
  });

  it("does not issue tokens for unknown, administrator, inactive, or suspended accounts", async () => {
    expect(await requestStaffPasswordRecovery("unknown@example.test")).toBeNull();
    expect(await requestStaffPasswordRecovery(adminEmail)).toBeNull();
    await prisma.user.update({ where: { id: facultyId }, data: { status: "INACTIVE" } });
    expect(await requestStaffPasswordRecovery(facultyEmail)).toBeNull();
    await prisma.user.update({ where: { id: facultyId }, data: { status: "SUSPENDED" } });
    expect(await requestStaffPasswordRecovery(facultyEmail)).toBeNull();
  });

  it("resets a faculty password with a single-use token, revokes sessions, and permits login", async () => {
    const recovery = await requestStaffPasswordRecovery(facultyEmail);
    expect(recovery).not.toBeNull();
    expect(await getStaffPasswordResetInfo(recovery!.token)).toMatchObject({
      firstName: "Recovery",
    });
    await prisma.session.create({
      data: {
        sessionToken: `v113-session-${suffix}`,
        userId: facultyId,
        expires: new Date(Date.now() + 3_600_000),
      },
    });
    const newPassword = "New-Staff-Password!2026";
    await expect(resetStaffPassword(recovery!.token, newPassword)).resolves.toMatchObject({
      userId: facultyId,
    });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: facultyId } });
    expect(await verify(stored.passwordHash, newPassword)).toBe(true);
    expect(await verify(stored.passwordHash, originalPassword)).toBe(false);
    expect(await prisma.session.count({ where: { userId: facultyId } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { action: "staff.password_reset", entityId: facultyId },
      }),
    ).toBe(1);
    await expect(
      resetStaffPassword(recovery!.token, "Another-Password!2026"),
    ).rejects.toBeInstanceOf(StaffPasswordRecoveryError);

    expect((await loginAs(facultyEmail, originalPassword)).status).toBe(401);
    const success = await loginAs(facultyEmail, newPassword);
    expect(success.status).toBe(200);
    const body = (await success.json()) as { redirectTo?: string };
    expect(body.redirectTo).toBe("/dashboard");
  });

  it("rejects expired and superseded reset tokens", async () => {
    const first = await requestStaffPasswordRecovery(facultyEmail);
    await prisma.passwordResetToken.updateMany({
      where: { userId: facultyId, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    await expect(resetStaffPassword(first!.token, "Expired-Password!2026")).rejects.toBeInstanceOf(
      StaffPasswordRecoveryError,
    );

    const second = await requestStaffPasswordRecovery(facultyEmail);
    const third = await requestStaffPasswordRecovery(facultyEmail);
    await expect(
      resetStaffPassword(second!.token, "Superseded-Password!2026"),
    ).rejects.toBeInstanceOf(StaffPasswordRecoveryError);
    await expect(resetStaffPassword(third!.token, "Current-Password!2026")).resolves.toMatchObject({
      userId: facultyId,
    });
  });

  it("rejects a reset if the account is suspended after the request", async () => {
    const recovery = await requestStaffPasswordRecovery(facultyEmail);
    await prisma.user.update({ where: { id: facultyId }, data: { status: "SUSPENDED" } });
    await expect(
      resetStaffPassword(recovery!.token, "Suspended-Password!2026"),
    ).rejects.toBeInstanceOf(StaffPasswordRecoveryError);
  });
});
