import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { hash } from "argon2";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { reviewBadgeDefinition } from "@/modules/badge-library/services/badge-library-service";
import { addStudent } from "@/modules/rosters/services/roster-service";
import { runDeliveryCycle } from "@/modules/notifications/services/delivery-worker";
import { renderFacultyAccountEmail } from "@/modules/notifications/templates/faculty-account-email";
import { POST as login } from "@/app/api/auth/login/route";

import {
  expireFacultySuspensionForUser,
  processFacultySuspensionExpirations,
} from "./faculty-suspension-expiration-service";
import {
  grantFacultyAccountAuthorization,
  reactivateFaculty,
  suspendFaculty,
} from "./faculty-lifecycle-service";

const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
const roleIds: string[] = [];
let departmentId = "";
let admin: Actor;
let chair: Actor;
let approver: Actor;
let creator: Actor;
let teacher: Actor;
let courseId = "";
let definitionId = "";
let versionId = "";
let classId = "";
let studentNumber = "";

async function faculty(label: string, role: "ADMIN" | "FACULTY" = "FACULTY") {
  const id = `s8jexp-${label}-${suffix}-${randomUUID().slice(0, 6)}`;
  await prisma.user.create({
    data: {
      id,
      name: `S8J Expiration ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "synthetic-password-hash",
      role,
      status: "ACTIVE",
      ...(role === "FACULTY"
        ? {
            facultyProfile: {
              create: {
                departmentId,
                employeeId: `S8JEXP-${label}-${suffix}-${randomUUID().slice(0, 6)}`,
              },
            },
          }
        : {}),
    },
  });
  userIds.push(id);
  return { id, name: `S8J Expiration ${label}`, email: `${id}@example.test`, role } satisfies Actor;
}

async function suspendExpired(userId: string, actor: Actor = admin) {
  const history = await suspendFaculty(actor, userId, {
    reason: "Synthetic temporary suspension",
    remarks: "CONFIDENTIAL: do not include this reason in email.",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });
  await prisma.facultySuspensionHistory.update({
    where: { id: history.id },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  return history;
}

async function roleWith(slug: string, permissions: string[]) {
  const role = await prisma.facultyRole.create({
    data: {
      name: `S8J Expiration ${slug} ${suffix}`,
      slug: `s8jexp-${slug}-${suffix}`,
      isSystem: false,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  roleIds.push(role.id);
  return role;
}

beforeAll(async () => {
  const department = await prisma.department.create({
    data: {
      name: `S8J Expiration Department ${suffix}`,
      normalizedName: `s8j expiration department ${suffix}`,
    },
  });
  departmentId = department.id;
  admin = await faculty("admin", "ADMIN");
  chair = await faculty("chair");
  approver = await faculty("approver");
  creator = await faculty("creator");
  teacher = await faculty("teacher");

  const chairRole = await roleWith("chair", [
    "faculty.suspend",
    "faculty.reactivate",
    "faculty.suspension.view",
  ]);
  await prisma.facultyRoleAssignment.create({
    data: { userId: chair.id, roleId: chairRole.id, scope: "DEPARTMENT", departmentId },
  });
  const approverRole = await roleWith("approver", [
    "badge.proposal.review",
    "badge.proposal.approve",
    "badge.proposal.reject",
  ]);
  await prisma.facultyRoleAssignment.create({
    data: { userId: approver.id, roleId: approverRole.id, scope: "DEPARTMENT", departmentId },
  });

  const course = await prisma.course.create({
    data: {
      code: `S8JEXP-${suffix}`,
      normalizedCode: `S8JEXP-${suffix}`,
      title: "S8J Expiration Course",
      status: "ACTIVE",
    },
  });
  courseId = course.id;
  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: `S8J Expiration Badge ${suffix}`,
      createdByUserId: creator.id,
      status: "PENDING_APPROVAL",
    },
  });
  definitionId = definition.id;
  const version = await prisma.badgeDefinitionVersion.create({
    data: {
      badgeDefinitionId: definitionId,
      version: 1,
      name: `S8J Expiration Badge ${suffix}`,
      description: "Synthetic concurrency approval fixture",
      competencies: "Authorization",
      assessmentCriteria: "Synthetic concurrency approval fixture",
      issuingInstitution: "Holy Angel University — School of Computing",
      imagePath: "badges/s8jexp.png",
      criteria: "Synthetic concurrency approval fixture",
      status: "PENDING_APPROVAL",
      createdByUserId: creator.id,
    },
  });
  versionId = version.id;
  const classroom = await prisma.class.create({
    data: {
      ownerUserId: teacher.id,
      courseCode: `S8JEXP-${suffix}`,
      title: "S8J Expiration Class",
      section: "A",
      term: "First Semester",
      academicYear: "2026-2027",
    },
  });
  classId = classroom.id;
  studentNumber = `S8JEXP-${suffix}`;
});

afterAll(async () => {
  await prisma.facultyAccountAuthorization.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyNotification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultySuspensionHistory.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actorUserId: { in: userIds } }, { entityId: { in: userIds } }] },
  });
  await prisma.badgeDefinitionReview.deleteMany({
    where: { badgeDefinitionVersion: { badgeDefinitionId: definitionId } },
  });
  await prisma.badgeDefinitionVersion.deleteMany({ where: { badgeDefinitionId: definitionId } });
  await prisma.badgeDefinition.deleteMany({ where: { id: definitionId } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.classStudent.deleteMany({ where: { classId } });
  await prisma.student.deleteMany({ where: { studentNumber } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRolePermission.deleteMany({ where: { roleId: { in: roleIds } } });
  await prisma.facultyRole.deleteMany({ where: { id: { in: roleIds } } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { id: departmentId } });
});

describe("FR-S8-010 automatic faculty suspension expiration", () => {
  it("expires a due latest temporary suspension and restores the account atomically", async () => {
    const target = await faculty("core");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    await prisma.session.create({
      data: {
        sessionToken: randomUUID().replaceAll("-", ""),
        userId: target.id,
        expires: new Date(Date.now() + 3600_000),
      },
    });
    const suspension = await suspendExpired(target.id);
    const result = await expireFacultySuspensionForUser(prisma, target.id);
    expect(result).toMatchObject({ expired: true, suspensionHistoryId: suspension.id });
    const restored = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(restored.status).toBe("ACTIVE");
    expect(restored.passwordHash).toBe(before.passwordHash);
    expect(restored.sessionVersion).toBe(before.sessionVersion + 2);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    const history = await prisma.facultySuspensionHistory.findFirstOrThrow({
      where: { userId: target.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(history).toMatchObject({
      action: "EXPIRED",
      previousStatus: "SUSPENDED",
      newStatus: "ACTIVE",
      actorUserId: admin.id,
      createdByScope: "AUTOMATIC_EXPIRATION",
    });
    expect(history.reason).not.toContain("CONFIDENTIAL");
    const notification = await prisma.facultyNotification.findFirstOrThrow({
      where: { userId: target.id, type: "EXPIRED" },
    });
    expect(notification.status).toBe("PENDING");
    expect(notification.dedupeKey).toBe(`faculty:expired:${target.id}:${suspension.id}`);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "faculty.suspension_expired", entityId: target.id },
    });
    expect(audit.actorUserId).toBeNull();
    expect(JSON.stringify(audit.contextJson)).not.toContain("CONFIDENTIAL");
  });

  it("leaves an indefinite suspension active", async () => {
    const target = await faculty("indefinite");
    await suspendFaculty(admin, target.id, { reason: "Indefinite suspension" });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("leaves a future temporary suspension active", async () => {
    const target = await faculty("future");
    await suspendFaculty(admin, target.id, {
      reason: "Future temporary suspension",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("does not expire after a later reactivation", async () => {
    const target = await faculty("reactivated");
    await suspendExpired(target.id);
    await reactivateFaculty(admin, target.id, { reason: "Manual reactivation wins" });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    const latest = await prisma.facultySuspensionHistory.findFirstOrThrow({
      where: { userId: target.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(latest.action).toBe("REACTIVATED");
    expect(
      await prisma.facultyNotification.count({ where: { userId: target.id, type: "EXPIRED" } }),
    ).toBe(0);
  });

  it("does not expire from an old suspension after a newer suspension", async () => {
    const target = await faculty("replacement");
    await suspendExpired(target.id);
    await reactivateFaculty(admin, target.id, { reason: "Reset for replacement" });
    await suspendFaculty(admin, target.id, {
      reason: "Newer temporary suspension",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("ignores a status-only suspension without history", async () => {
    const target = await faculty("status-only");
    await prisma.user.update({ where: { id: target.id }, data: { status: "SUSPENDED" } });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("does not restore deleted faculty", async () => {
    const target = await faculty("deleted");
    await suspendExpired(target.id);
    await prisma.user.update({ where: { id: target.id }, data: { deletedAt: new Date() } });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("does not process a non-faculty account", async () => {
    await expect(expireFacultySuspensionForUser(prisma, admin.id)).resolves.toMatchObject({
      expired: false,
    });
  });

  it("does not process a stale due history on an active account", async () => {
    const target = await faculty("stale-active");
    await prisma.facultySuspensionHistory.create({
      data: {
        userId: target.id,
        action: "SUSPENDED",
        previousStatus: "ACTIVE",
        newStatus: "SUSPENDED",
        reason: "Stale synthetic history",
        effectiveAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
        actorUserId: admin.id,
        createdByScope: "ADMIN",
      },
    });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
  });

  it("does not process a legacy suspension without an expiration", async () => {
    const target = await faculty("legacy");
    await prisma.user.update({ where: { id: target.id }, data: { status: "SUSPENDED" } });
    await prisma.facultySuspensionHistory.create({
      data: {
        userId: target.id,
        action: "SUSPENDED",
        previousStatus: "ACTIVE",
        newStatus: "SUSPENDED",
        reason: "Legacy suspension without expiration",
        effectiveAt: new Date(Date.now() - 120_000),
        expiresAt: null,
        actorUserId: admin.id,
        createdByScope: "ADMIN",
      },
    });
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: false,
    });
  });

  it("is idempotent across repeated direct expiration attempts", async () => {
    const target = await faculty("idempotent");
    await suspendExpired(target.id);
    const first = await expireFacultySuspensionForUser(prisma, target.id);
    const second = await expireFacultySuspensionForUser(prisma, target.id);
    expect(first.expired).toBe(true);
    expect(second.expired).toBe(false);
    expect(
      await prisma.facultySuspensionHistory.count({
        where: { userId: target.id, action: "EXPIRED" },
      }),
    ).toBe(1);
    expect(
      await prisma.facultyNotification.count({ where: { userId: target.id, type: "EXPIRED" } }),
    ).toBe(1);
  });

  it("finds and processes due suspensions in the background batch", async () => {
    const first = await faculty("batch-one");
    const second = await faculty("batch-two");
    const future = await faculty("batch-future");
    await suspendExpired(first.id);
    await suspendExpired(second.id);
    await suspendFaculty(admin, future.id, {
      reason: "Future batch exclusion",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const result = await processFacultySuspensionExpirations(prisma);
    expect(result.userIds).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(result.userIds).not.toContain(future.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: future.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("delivers the expiration notification through the existing worker cycle", async () => {
    const target = await faculty("worker");
    await suspendExpired(target.id);
    const sent: Array<{ to: string; subject: string; text: string }> = [];
    await runDeliveryCycle(
      prisma,
      {
        send: async ({ to, email }) => {
          sent.push({ to, subject: email.subject, text: email.text });
          return { messageId: `s8j-expiration-${randomUUID()}` };
        },
      },
      {
        batchSize: 50,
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
    const message = sent.find(
      (item) =>
        item.to === target.email &&
        item.subject === "HAU SOC Digital Badging System – Account Access Restored",
    );
    expect(message?.subject).toBe("HAU SOC Digital Badging System – Account Access Restored");
    expect(message?.text).toContain("temporary access suspension");
    expect(message?.text).toContain("has ended");
    expect(message?.text).not.toContain("CONFIDENTIAL");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("uses the configured institutional time zone when dates are displayed", () => {
    const effectiveAt = new Date("2026-12-04T23:30:00.000Z");
    const manila = renderFacultyAccountEmail({
      kind: "SUSPENDED",
      facultyName: "Timezone Faculty",
      email: "timezone@example.test",
      departmentName: "SOC",
      roleSummary: "Faculty",
      portalUrl: "https://badges.example.edu/login",
      effectiveAt,
      timeZone: "Asia/Manila",
    });
    const honolulu = renderFacultyAccountEmail({
      kind: "SUSPENDED",
      facultyName: "Timezone Faculty",
      email: "timezone@example.test",
      departmentName: "SOC",
      roleSummary: "Faculty",
      portalUrl: "https://badges.example.edu/login",
      effectiveAt,
      timeZone: "Pacific/Honolulu",
    });
    expect(manila.text).toContain("December 5, 2026");
    expect(honolulu.text).toContain("December 4, 2026");
  });

  it("preserves the password and invalidates all prior sessions", async () => {
    const target = await faculty("sessions");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    await prisma.session.createMany({
      data: [1, 2].map(() => ({
        sessionToken: randomUUID().replaceAll("-", ""),
        userId: target.id,
        expires: new Date(Date.now() + 3600_000),
      })),
    });
    await suspendExpired(target.id);
    await expireFacultySuspensionForUser(prisma, target.id);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.sessionVersion).toBe(before.sessionVersion + 2);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
  });

  it("records the original suspender as provenance while the audit remains system-owned", async () => {
    const target = await faculty("provenance");
    await grantFacultyAccountAuthorization(admin, {
      actorUserId: chair.id,
      targetUserId: target.id,
      permission: "faculty.suspend",
    });
    await suspendExpired(target.id, chair);
    const result = await expireFacultySuspensionForUser(prisma, target.id);
    const history = await prisma.facultySuspensionHistory.findUniqueOrThrow({
      where: { id: result.historyId! },
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "faculty.suspension_expired", entityId: target.id },
    });
    expect(history.actorUserId).toBe(chair.id);
    expect(history.createdByScope).toBe("AUTOMATIC_EXPIRATION");
    expect(audit.actorUserId).toBeNull();
  });

  it("expires a delegated temporary suspension without changing manual reactivation authority", async () => {
    const target = await faculty("delegated");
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
    await suspendExpired(target.id, chair);
    await expect(expireFacultySuspensionForUser(prisma, target.id)).resolves.toMatchObject({
      expired: true,
    });
    await suspendFaculty(admin, target.id, {
      reason: "Administrator follow-up suspension",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await expect(
      reactivateFaculty(chair, target.id, { reason: "Delegated override attempt" }),
    ).rejects.toThrow(/Administrator-imposed/i);
    await reactivateFaculty(admin, target.id, { reason: "Administrator cleanup" });
  });

  it("restores an expired suspension during staff login and issues a new session", async () => {
    const target = await faculty("login-expired");
    const passwordHash = await hash("Expiration-Password!2026", { type: 2 });
    await prisma.user.update({ where: { id: target.id }, data: { passwordHash } });
    await suspendExpired(target.id);
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const response = await login(
      new Request(`${appUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: new URL(appUrl).origin },
        body: JSON.stringify({
          email: target.email,
          password: "Expiration-Password!2026",
          portal: "staff",
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, redirectTo: "/dashboard" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(1);
    expect(
      await prisma.facultySuspensionHistory.count({
        where: { userId: target.id, action: "EXPIRED" },
      }),
    ).toBe(1);
  });

  it("denies staff login before a temporary suspension expires", async () => {
    const target = await faculty("login-future");
    const passwordHash = await hash("Expiration-Password!2026", { type: 2 });
    await prisma.user.update({ where: { id: target.id }, data: { passwordHash } });
    await suspendFaculty(admin, target.id, {
      reason: "Future login denial",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const response = await login(
      new Request(`${appUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: new URL(appUrl).origin },
        body: JSON.stringify({
          email: target.email,
          password: "Expiration-Password!2026",
          portal: "staff",
        }),
      }),
    );
    expect(response.status).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
  });

  it("does not duplicate a transition when expiration races a manual reactivation", async () => {
    const target = await faculty("race-reactivate");
    await suspendExpired(target.id);
    let reached!: () => void;
    let release!: () => void;
    const reachedLock = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const expiration = expireFacultySuspensionForUser(prisma, target.id, new Date(), {
      beforeUserLock: async () => {
        reached();
        await released;
      },
    });
    await reachedLock;
    await reactivateFaculty(admin, target.id, { reason: "Concurrent manual reactivation" });
    release();
    await expect(expiration).resolves.toMatchObject({ expired: false });
    expect(
      await prisma.facultySuspensionHistory.count({
        where: { userId: target.id, action: "EXPIRED" },
      }),
    ).toBe(0);
    const latest = await prisma.facultySuspensionHistory.findFirstOrThrow({
      where: { userId: target.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    expect(latest.action).toBe("REACTIVATED");
  });

  it("rejects badge approval when the approver is suspended concurrently", async () => {
    let reached!: () => void;
    let release!: () => void;
    const reachedLock = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const approval = reviewBadgeDefinition(approver, versionId, "APPROVED", "Race check", {
      beforeActorLock: async () => {
        reached();
        await released;
      },
    });
    await reachedLock;
    await suspendFaculty(admin, approver.id, { reason: "Concurrent approver suspension" });
    release();
    await expect(approval).rejects.toThrow(/no longer authorized/i);
    expect(
      (await prisma.badgeDefinitionVersion.findUniqueOrThrow({ where: { id: versionId } })).status,
    ).toBe("PENDING_APPROVAL");
    expect(
      await prisma.badgeDefinitionReview.count({
        where: { badgeDefinitionVersionId: versionId, actorUserId: approver.id },
      }),
    ).toBe(0);
  });

  it("rejects roster mutation when the class owner is suspended concurrently", async () => {
    let reached!: () => void;
    let release!: () => void;
    const reachedLock = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const enrollment = addStudent(
      teacher,
      classId,
      {
        studentNumber,
        firstName: "Race",
        lastName: "Student",
        email: `${studentNumber.toLowerCase()}@example.test`,
      },
      {
        beforeActorLock: async () => {
          reached();
          await released;
        },
      },
    );
    await reachedLock;
    await suspendFaculty(admin, teacher.id, { reason: "Concurrent class owner suspension" });
    release();
    await expect(enrollment).rejects.toThrow(/no longer authorized/i);
    expect(await prisma.student.count({ where: { studentNumber } })).toBe(0);
    expect(await prisma.classStudent.count({ where: { classId } })).toBe(0);
  });
});
