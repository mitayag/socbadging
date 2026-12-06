import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import { hasPermission } from "@/modules/access/services/faculty-permission-service";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { resetFacultyAccessDelegated, getFacultyDelegation } from "./faculty-delegation-service";

const suffix = randomUUID().slice(0, 8);
let admin: Actor;
let support: Actor;
let target: Actor;
let outsider: Actor;
let departmentId = "";
let otherDepartmentId = "";
let classId = "";
const userIds: string[] = [];
const roleIds: string[] = [];

async function createUser(label: string, role: "ADMIN" | "FACULTY", departmentId: string | null) {
  const id = `s8c1-${label}-${suffix}`;
  const user = await prisma.user.create({
    data: {
      id,
      name: `Stage 8C1 ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(user.id);
  if (departmentId) {
    await prisma.facultyProfile.create({
      data: { userId: user.id, departmentId, employeeId: `${id}-emp` },
    });
  }
  return { id: user.id, name: user.name, email: user.email, role } satisfies Actor;
}

beforeAll(async () => {
  const department = await prisma.department.create({
    data: { name: `S8C1 Dept ${suffix}`, normalizedName: `s8c1 dept ${suffix}` },
  });
  departmentId = department.id;
  const other = await prisma.department.create({
    data: { name: `S8C1 Other ${suffix}`, normalizedName: `s8c1 other ${suffix}` },
  });
  otherDepartmentId = other.id;
  admin = await createUser("admin", "ADMIN", null);
  support = await createUser("support", "FACULTY", departmentId);
  target = await createUser("target", "FACULTY", departmentId);
  outsider = await createUser("outsider", "FACULTY", otherDepartmentId);

  const supportRole = await prisma.facultyRole.create({
    data: {
      id: `s8c1-role-${suffix}`,
      slug: `s8c1-support-${suffix}`,
      name: "Account Support Test",
      permissions: { create: [{ permission: "faculty.password.reset" }] },
    },
  });
  roleIds.push(supportRole.id);
  await prisma.facultyRoleAssignment.create({
    data: { userId: support.id, roleId: supportRole.id, scope: "DEPARTMENT", departmentId },
  });
  const owned = await prisma.class.create({
    data: {
      ownerUserId: target.id,
      courseCode: `S8C1-${suffix}`,
      title: "S8C1 Class",
      section: "A",
      term: "First Semester",
      academicYear: "2026-2027",
      status: "ACTIVE",
    },
  });
  classId = owned.id;
  await prisma.facultyPermissionGrant.create({
    data: {
      userId: support.id,
      permission: "badge.proposal.review",
      scope: "CLASS",
      classId,
    },
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyNotification.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { createdByUserId: { in: userIds } }] },
  });
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyPermissionGrant.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRolePermission.deleteMany({ where: { roleId: { in: roleIds } } });
  await prisma.facultyRole.deleteMany({ where: { id: { in: roleIds } } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { id: { in: [departmentId, otherDepartmentId] } } });
});

describe("Stage 8C1 delegation and delegated reset (MariaDB)", () => {
  it("supports CLASS-scoped individual grants", async () => {
    expect(await hasPermission(support, "badge.proposal.review", { classId })).toBe(true);
    expect(await hasPermission(support, "badge.proposal.review", { classId: "other-class" })).toBe(
      false,
    );
  });

  it("resets an in-scope faculty password, revokes sessions and audits the action", async () => {
    await prisma.session.create({
      data: {
        sessionToken: `s8c1-session-${suffix}`,
        userId: target.id,
        expires: new Date(Date.now() + 60_000),
      },
    });
    const result = await resetFacultyAccessDelegated(support, target.id);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(user.mustChangePassword).toBe(true);
    expect(user.temporaryPasswordExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(user.passwordResetGeneration).toBeGreaterThan(0);
    expect(result.notificationStatus).toBe("PENDING");
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);
    const audit = await prisma.auditLog.findFirst({
      where: { action: "faculty.access_reset_delegated", entityId: target.id },
    });
    expect(audit?.actorUserId).toBe(support.id);
    expect(JSON.stringify(audit?.contextJson)).not.toContain("TemporaryPass");
  });

  it("denies out-of-scope, Administrator, and permissionless reset attempts", async () => {
    await expect(resetFacultyAccessDelegated(support, outsider.id)).rejects.toThrow();
    await expect(resetFacultyAccessDelegated(support, admin.id)).rejects.toThrow("Only faculty");
    await expect(resetFacultyAccessDelegated(target, support.id)).rejects.toThrow();
  });

  it("returns effective delegation for the administrator preview", async () => {
    const delegation = await getFacultyDelegation(admin, support.id);
    expect(delegation.effective.length).toBeGreaterThanOrEqual(2);
    expect(delegation.effective.some((entry) => entry.class?.id === classId)).toBe(true);
  });
});
