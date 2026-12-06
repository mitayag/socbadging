import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID, createHash } from "node:crypto";

import { hash, verify } from "argon2";

import { POST as login } from "@/app/api/auth/login/route";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  activateFacultyAccount,
  grantFacultyAccountAuthorization,
  listFacultySuspensionHistory,
  reactivateFaculty,
  suspendFaculty,
} from "./faculty-lifecycle-service";
import { createFaculty } from "./faculty-service";
import { processFacultyNotifications } from "./faculty-notification-worker";

const suffix = randomUUID().slice(0, 8);
let admin: Actor;
let chair: Actor;
let standard: Actor;
let target: Actor;
let outsider: Actor;
let expiring: Actor;
let targetDeptId = "";
let outsiderDeptId = "";
const userIds: string[] = [];
const roleIds: string[] = [];
const originalHash = await hash("Original-Password!2026", { type: 2 });

async function user(label: string, role: "ADMIN" | "FACULTY", departmentId?: string) {
  const id = `s8j5a-${label}-${suffix}`;
  await prisma.user.create({
    data: {
      id,
      name: `S8J5A ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: originalHash,
      role,
      status: "ACTIVE",
      loginStatus: label === "target" ? "CONFIRMED_NEVER" : "PREVIOUSLY_LOGGED_IN",
      ...(role === "FACULTY"
        ? {
            facultyProfile: {
              create: {
                departmentId: departmentId ?? null,
                employeeId: `S8J5A-${label}-${suffix}`,
              },
            },
          }
        : {}),
    },
  });
  userIds.push(id);
  return { id, name: `S8J5A ${label}`, email: `${id}@example.test`, role } satisfies Actor;
}

async function roleWith(permissions: string[]) {
  const role = await prisma.facultyRole.create({
    data: {
      name: `S8J5A Role ${suffix} ${randomUUID().slice(0, 4)}`,
      slug: `s8j5a-${suffix}-${randomUUID().slice(0, 4)}`,
      isSystem: false,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  roleIds.push(role.id);
  return role;
}

beforeAll(async () => {
  const dept = await prisma.department.create({
    data: { name: `S8J5A Dept ${suffix}`, normalizedName: `s8j5a dept ${suffix}` },
  });
  const other = await prisma.department.create({
    data: { name: `S8J5A Other ${suffix}`, normalizedName: `s8j5a other ${suffix}` },
  });
  targetDeptId = dept.id;
  outsiderDeptId = other.id;
  admin = await user("admin", "ADMIN");
  target = await user("target", "FACULTY", dept.id);
  outsider = await user("outsider", "FACULTY", other.id);
  expiring = await user("expiring", "FACULTY", dept.id);
  chair = await user("chair", "FACULTY", dept.id);
  standard = await user("standard", "FACULTY", dept.id);
  const chairRole = await roleWith([
    "faculty.suspend",
    "faculty.reactivate",
    "faculty.suspension.view",
  ]);
  await prisma.facultyRoleAssignment.create({
    data: {
      userId: chair.id,
      roleId: chairRole.id,
      scope: "DEPARTMENT",
      departmentId: dept.id,
    },
  });
  const programCoordinatorRole = await prisma.facultyRole.findUniqueOrThrow({
    where: { slug: "program-coordinator" },
  });
  await prisma.facultyRoleAssignment.create({
    data: {
      userId: chair.id,
      roleId: programCoordinatorRole.id,
      scope: "DEPARTMENT",
      departmentId: dept.id,
    },
  });
});

afterAll(async () => {
  await prisma.facultyAccountAuthorization.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyNotification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultySuspensionHistory.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRole.deleteMany({ where: { id: { in: roleIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { id: { in: [targetDeptId, outsiderDeptId] } } });
});

describe("FR-S8-010 faculty lifecycle", () => {
  it("suspends, revokes sessions, preserves passwords and reactivates with history", async () => {
    await prisma.session.create({
      data: {
        sessionToken: createHash("sha256").update(randomUUID()).digest("hex"),
        userId: target.id,
        expires: new Date(Date.now() + 3600_000),
      },
    });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    await suspendFaculty(admin, target.id, {
      reason: "Administrative review",
      remarks: "Synthetic test",
    });
    const suspended = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(suspended.status).toBe("SUSPENDED");
    expect(suspended.passwordHash).toBe(before.passwordHash);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    expect(
      await prisma.facultyNotification.count({ where: { userId: target.id, type: "SUSPENDED" } }),
    ).toBe(1);
    await expect(
      suspendFaculty(admin, target.id, { reason: "Duplicate suspension" }),
    ).rejects.toThrow(/already suspended/i);

    await reactivateFaculty(admin, target.id, { reason: "Review completed" });
    const active = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(active.status).toBe("ACTIVE");
    expect(active.passwordHash).toBe(before.passwordHash);
    const history = await listFacultySuspensionHistory(admin, target.id);
    expect(history.map((item) => item.action)).toEqual(["REACTIVATED", "SUSPENDED"]);
  });

  it("enforces Program Coordinator scope, explicit account grants and protected-account rules", async () => {
    expect(
      await prisma.facultyRoleAssignment.findFirst({
        where: { userId: chair.id, role: { slug: "program-coordinator" } },
      }),
    ).not.toBeNull();
    await expect(
      suspendFaculty(standard, target.id, { reason: "Unauthorized suspension" }),
    ).rejects.toThrow(/scope|permission/i);
    await expect(
      suspendFaculty(chair, target.id, { reason: "Department scope alone" }),
    ).rejects.toThrow(/explicitly authorized/i);
    await expect(
      suspendFaculty(chair, outsider.id, { reason: "Out of department" }),
    ).rejects.toThrow(/explicitly authorized/i);
    await expect(suspendFaculty(chair, chair.id, { reason: "Self suspension" })).rejects.toThrow(
      /own access/i,
    );
    await grantFacultyAccountAuthorization(admin, {
      actorUserId: chair.id,
      targetUserId: target.id,
      permission: "faculty.suspend",
    });
    await grantFacultyAccountAuthorization(admin, {
      actorUserId: chair.id,
      targetUserId: target.id,
      permission: "faculty.reactivate",
    });
    await suspendFaculty(chair, target.id, { reason: "Authorized account review" });
    await reactivateFaculty(chair, target.id, { reason: "Authorized review complete" });
    await expect(suspendFaculty(admin, admin.id, { reason: "Admin protection" })).rejects.toThrow(
      /Faculty account not found/i,
    );
    await suspendFaculty(admin, target.id, { reason: "Administrator review" });
    await expect(
      reactivateFaculty(chair, target.id, { reason: "Delegated override attempt" }),
    ).rejects.toThrow(/Administrator-imposed/i);
    await reactivateFaculty(admin, target.id, { reason: "Administrator review complete" });
  });

  it("activates a confirmed-never faculty account with a single-use hashed token", async () => {
    const raw = randomUUID() + randomUUID();
    const token = await prisma.facultyActivationToken.create({
      data: {
        userId: target.id,
        tokenHash: createHash("sha256").update(raw).digest("hex"),
        expiresAt: new Date(Date.now() + 3600_000),
        createdByUserId: admin.id,
      },
    });
    await activateFacultyAccount(raw, "New-Permanent-Password!2026");
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(updated.mustChangePassword).toBe(false);
    expect(await verify(updated.passwordHash, "New-Permanent-Password!2026")).toBe(true);
    expect(
      (await prisma.facultyActivationToken.findUniqueOrThrow({ where: { id: token.id } })).usedAt,
    ).not.toBeNull();
    await expect(activateFacultyAccount(raw, "Another-Password!2026")).rejects.toThrow(
      /invalid|expired|used/i,
    );
  });

  it("denies login before suspension expiry and restores the account after expiry", async () => {
    const rateLimitStartedAt = new Date(Date.now() - 1000);
    const passwordHash = (await prisma.user.findUniqueOrThrow({ where: { id: expiring.id } }))
      .passwordHash;
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const attemptLogin = () =>
      login(
        new Request(`${appUrl}/api/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: new URL(appUrl).origin },
          body: JSON.stringify({
            email: expiring.email,
            password: "Original-Password!2026",
            portal: "staff",
          }),
        }),
      );

    try {
      const suspension = await suspendFaculty(admin, expiring.id, {
        reason: "Time-limited suspension integration test",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
      expect((await attemptLogin()).status).toBe(401);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: expiring.id } })).status).toBe(
        "SUSPENDED",
      );
      expect(await prisma.session.count({ where: { userId: expiring.id } })).toBe(0);

      await prisma.facultySuspensionHistory.update({
        where: { id: suspension.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const response = await attemptLogin();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, redirectTo: "/dashboard" });
      const restored = await prisma.user.findUniqueOrThrow({ where: { id: expiring.id } });
      expect(restored.status).toBe("ACTIVE");
      expect(restored.passwordHash).toBe(passwordHash);
      expect(await prisma.session.count({ where: { userId: expiring.id } })).toBe(1);
    } finally {
      await prisma.rateLimitBucket.deleteMany({
        where: { policy: "login", createdAt: { gte: rateLimitStartedAt } },
      });
    }
  });
});

describe("FR-S8-010 faculty onboarding", () => {
  it("creates a pending account without an operator password and activates it through a single-use link", async () => {
    const assignedRole = await roleWith(["class.create"]);
    const created = await createFaculty(admin, {
      name: "S8J5A Onboarded Faculty",
      email: `s8j5a-onboarded-${suffix}@example.test`,
      departmentId: targetDeptId,
      roleIds: [assignedRole.id],
      permissions: [],
      delegationScope: "SCHOOL",
      delegationCourseId: "",
      delegationClassId: "",
      employeeId: `S8J5A-ONB-${suffix}`,
      title: "Instructor",
      bio: "",
    });
    userIds.push(created.id);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
    expect(user.loginStatus).toBe("CONFIRMED_NEVER");
    expect(user.mustChangePassword).toBe(true);
    expect(user.status).toBe("ACTIVE");
    expect(await verify(user.passwordHash, "Temporary-Pass!2026")).toBe(false);

    const rateLimitStartedAt = new Date(Date.now() - 1000);
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const attemptLogin = (password: string) =>
      login(
        new Request(`${appUrl}/api/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: new URL(appUrl).origin },
          body: JSON.stringify({ email: user.email, password, portal: "staff" }),
        }),
      );

    try {
      expect((await attemptLogin("Temporary-Pass!2026")).status).toBe(401);
      expect((await attemptLogin("Any-Other-Password!2026")).status).toBe(401);

      const queued = await prisma.facultyNotification.findFirstOrThrow({
        where: { userId: created.id, type: "WELCOME" },
      });
      expect(queued.status).toBe("PENDING");
      const sent: Array<{ to: string; text: string }> = [];
      await processFacultyNotifications(
        prisma,
        {
          send: async ({ to, email }) => {
            sent.push({ to, text: email.text });
            return { messageId: "faculty-welcome-1" };
          },
        },
        {
          batchSize: 20,
          claimLeaseSeconds: 120,
          maxAttempts: 3,
          retryBaseDelaySeconds: 60,
          deliveryChannel: "mailpit",
          recipientPolicy: "local",
          externalEnabled: false,
          controlledAcceptanceOnly: false,
          allowlist: [],
        },
      );
      const message = sent.find((item) => item.to === user.email);
      expect(message?.text).toContain("S8J5A Dept " + suffix);
      expect(message?.text.toLowerCase()).not.toContain("temporary password");
      expect(message?.text).toContain("/faculty/activate/");
      const token = await prisma.facultyActivationToken.findFirst({
        where: { userId: created.id, usedAt: null },
      });
      expect(token).not.toBeNull();
      expect(token?.expiresAt.getTime()).toBeGreaterThan(Date.now());
      const raw = message?.text.match(/faculty\/activate\/([A-Za-z0-9_-]+)/)?.[1];
      expect(raw).toBeTruthy();
      await activateFacultyAccount(raw!, "Onboarded-Permanent!2026");
      const activated = await prisma.user.findUniqueOrThrow({ where: { id: created.id } });
      expect(activated.mustChangePassword).toBe(false);
      expect(await verify(activated.passwordHash, "Onboarded-Permanent!2026")).toBe(true);
      expect(
        await prisma.facultyRoleAssignment.count({
          where: { userId: created.id, roleId: assignedRole.id, scope: "SCHOOL" },
        }),
      ).toBe(1);
      const response = await attemptLogin("Onboarded-Permanent!2026");
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, role: "FACULTY" });
    } finally {
      await prisma.rateLimitBucket.deleteMany({
        where: { policy: "login", createdAt: { gte: rateLimitStartedAt } },
      });
    }
  });
});
