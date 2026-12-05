import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  FacultyLifecycleError,
  getFacultyAccountAccess,
  grantFacultyAccountAuthorization,
  reactivateFaculty,
  resendFacultyActivation,
  suspendFaculty,
} from "./faculty-lifecycle-service";
import { resetFacultyAccessDelegated } from "./faculty-delegation-service";
import { getFacultySupportAccess, listFacultySupportRecords } from "./faculty-support-service";

const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
const roleIds: string[] = [];
const userIds: string[] = [];
const departmentIds: string[] = [];

let admin: Actor;
let resetSupport: Actor;
let schoolSupport: Actor;
let lifecycleSupport: Actor;
let ordinary: Actor;
let chairSeeded: Actor;
let coordinatorSeeded: Actor;
let activeA: Actor;
let suspendedA: Actor;
let targetB: Actor;
let administratorTarget: Actor;
let deptA = "";
let deptB = "";
let deptS = "";

async function createDepartment(label: string) {
  const id = `s8t8-dept-${label}-${suffix}`;
  await prisma.department.create({
    data: { id, name: `S8T8 ${label} ${suffix}`, normalizedName: `s8t8 ${label} ${suffix}` },
  });
  departmentIds.push(id);
  return id;
}

async function createUser(
  label: string,
  role: "ADMIN" | "FACULTY",
  departmentId: string | null,
  status: "ACTIVE" | "SUSPENDED" = "ACTIVE",
): Promise<Actor> {
  const id = `s8t8-${label}-${suffix}`;
  const user = await prisma.user.create({
    data: {
      id,
      name: `S8T8 ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role,
      status,
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      firstLoginAt: status === "ACTIVE" ? new Date() : null,
      lastLoginAt: status === "ACTIVE" ? new Date() : null,
      ...(role === "FACULTY"
        ? { facultyProfile: { create: { departmentId, employeeId: `${id}-emp` } } }
        : {}),
    },
  });
  userIds.push(user.id);
  return { id: user.id, name: user.name, email: user.email, role };
}

async function grantRole(
  actor: Actor,
  label: string,
  permissions: string[],
  scope: "SCHOOL" | "DEPARTMENT",
  departmentId: string | null,
) {
  const roleId = `s8t8-role-${label}-${suffix}`;
  await prisma.facultyRole.create({
    data: {
      id: roleId,
      slug: `s8t8-${label}-${suffix}`,
      name: `S8T8 ${label} ${suffix}`,
      isSystem: false,
      isProtected: false,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
  roleIds.push(roleId);
  await prisma.facultyRoleAssignment.create({
    data: { userId: actor.id, roleId, scope, departmentId },
  });
}

beforeAll(async () => {
  deptA = await createDepartment("a");
  deptB = await createDepartment("b");
  deptS = await createDepartment("support");
  admin = await createUser("admin", "ADMIN", null);
  resetSupport = await createUser("reset-support", "FACULTY", deptS);
  schoolSupport = await createUser("school-support", "FACULTY", deptS);
  lifecycleSupport = await createUser("lifecycle-support", "FACULTY", deptS);
  ordinary = await createUser("ordinary", "FACULTY", deptS);
  chairSeeded = await createUser("chair-seeded", "FACULTY", deptS);
  coordinatorSeeded = await createUser("coordinator-seeded", "FACULTY", deptS);
  activeA = await createUser("active-a", "FACULTY", deptA);
  suspendedA = await createUser("suspended-a", "FACULTY", deptA, "SUSPENDED");
  targetB = await createUser("target-b", "FACULTY", deptB);
  administratorTarget = await createUser("administrator-target", "ADMIN", null);
  for (let index = 0; index < 9; index += 1) {
    await createUser(`extra-a-${index}`, "FACULTY", deptA);
  }

  const [chairRole, coordinatorRole] = await Promise.all([
    prisma.facultyRole.findUniqueOrThrow({ where: { slug: "department-chair" } }),
    prisma.facultyRole.findUniqueOrThrow({ where: { slug: "program-coordinator" } }),
  ]);
  await prisma.facultyRoleAssignment.createMany({
    data: [
      { userId: chairSeeded.id, roleId: chairRole.id, scope: "DEPARTMENT", departmentId: deptS },
      {
        userId: coordinatorSeeded.id,
        roleId: coordinatorRole.id,
        scope: "DEPARTMENT",
        departmentId: deptS,
      },
    ],
  });
  await grantRole(resetSupport, "reset", ["faculty.password.reset"], "DEPARTMENT", deptA);
  await grantRole(schoolSupport, "school-reset", ["faculty.password.reset"], "SCHOOL", null);
  await grantRole(
    lifecycleSupport,
    "lifecycle",
    ["faculty.suspend", "faculty.reactivate", "faculty.suspension.view"],
    "DEPARTMENT",
    deptA,
  );
  await grantFacultyAccountAuthorization(admin, {
    actorUserId: lifecycleSupport.id,
    targetUserId: activeA.id,
    permission: "faculty.suspend",
  });
  await grantFacultyAccountAuthorization(admin, {
    actorUserId: lifecycleSupport.id,
    targetUserId: suspendedA.id,
    permission: "faculty.reactivate",
  });
});

afterAll(async () => {
  await prisma.facultyAccountAuthorization.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: userIds } },
        { targetUserId: { in: userIds } },
        { grantedByUserId: { in: userIds } },
      ],
    },
  });
  await prisma.facultyNotification.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { createdByUserId: { in: userIds } }] },
  });
  await prisma.facultySuspensionHistory.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { actorUserId: { in: userIds } }] },
  });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRolePermission.deleteMany({ where: { roleId: { in: roleIds } } });
  await prisma.facultyRole.deleteMany({ where: { id: { in: roleIds } } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { id: { in: departmentIds } } });
});

describe("Task 08 faculty support scope and actions", () => {
  it("hides support access from ordinary faculty and enables it only with support permissions", async () => {
    await expect(getFacultySupportAccess(ordinary)).resolves.toMatchObject({ canAccess: false });
    await expect(getFacultySupportAccess(resetSupport)).resolves.toMatchObject({
      canAccess: true,
      admin: false,
    });
    await expect(getFacultySupportAccess(admin)).resolves.toMatchObject({
      canAccess: true,
      admin: true,
    });
  });

  it("does not infer support access from the seeded chair or coordinator role names", async () => {
    await expect(getFacultySupportAccess(chairSeeded)).resolves.toMatchObject({
      canAccess: false,
    });
    await expect(getFacultySupportAccess(coordinatorSeeded)).resolves.toMatchObject({
      canAccess: false,
    });
  });

  it("re-evaluates support capability after a delegated permission is revoked", async () => {
    await expect(getFacultySupportAccess(ordinary)).resolves.toMatchObject({ canAccess: false });
    await grantRole(ordinary, "revoked-grant", ["faculty.password.reset"], "SCHOOL", null);
    await expect(getFacultySupportAccess(ordinary)).resolves.toMatchObject({ canAccess: true });
    await prisma.facultyRoleAssignment.deleteMany({ where: { userId: ordinary.id } });
    await expect(getFacultySupportAccess(ordinary)).resolves.toMatchObject({ canAccess: false });
  });

  it("applies department scope before counts, search and pagination", async () => {
    const firstPage = await listFacultySupportRecords(resetSupport, { pageSize: 10 });
    expect(firstPage.total).toBe(11);
    expect(firstPage.pageCount).toBe(2);
    expect(firstPage.items).toHaveLength(10);
    expect(firstPage.items.some((item) => item.id === targetB.id)).toBe(false);
    expect(firstPage.items.some((item) => item.id === resetSupport.id)).toBe(false);

    const secondPage = await listFacultySupportRecords(resetSupport, { page: 2, pageSize: 10 });
    expect(secondPage.items).toHaveLength(1);

    const search = await listFacultySupportRecords(resetSupport, { query: "active-a" });
    expect(search.items.map((item) => item.id)).toEqual([activeA.id]);
    const outOfScopeSearch = await listFacultySupportRecords(resetSupport, { query: "target-b" });
    expect(outOfScopeSearch.total).toBe(0);

    const suspended = await listFacultySupportRecords(resetSupport, { status: "SUSPENDED" });
    expect(suspended.items.map((item) => item.id)).toEqual([suspendedA.id]);
  });

  it("honours school scope and excludes administrators", async () => {
    const result = await listFacultySupportRecords(schoolSupport, { query: "target-b" });
    expect(result.items.map((item) => item.id)).toEqual([targetB.id]);
    const all = await listFacultySupportRecords(schoolSupport, { pageSize: 50 });
    expect(all.items.some((item) => item.id === administratorTarget.id)).toBe(false);
  });

  it("lists only explicitly authorized lifecycle targets with accurate capabilities", async () => {
    const result = await listFacultySupportRecords(lifecycleSupport, { pageSize: 50 });
    expect(new Set(result.items.map((item) => item.id))).toEqual(
      new Set([activeA.id, suspendedA.id]),
    );
    const active = result.items.find((item) => item.id === activeA.id)!;
    const suspended = result.items.find((item) => item.id === suspendedA.id)!;
    expect(active.actions).toMatchObject({
      canSuspend: true,
      canReactivate: false,
      canResetPassword: false,
      canResendActivation: true,
    });
    expect(suspended.actions).toMatchObject({
      canSuspend: false,
      canReactivate: true,
    });
    expect(active.rolesVisible).toBe(false);
  });

  it("reuses delegated reset authorization and rejects out-of-scope or administrator targets", async () => {
    await expect(
      resetFacultyAccessDelegated(resetSupport, activeA.id, "TemporaryPass!2026"),
    ).resolves.toMatchObject({ userId: activeA.id });
    expect(
      await prisma.auditLog.count({
        where: { action: "faculty.access_reset_delegated", entityId: activeA.id },
      }),
    ).toBe(1);
    await expect(
      resetFacultyAccessDelegated(resetSupport, targetB.id, "TemporaryPass!2026"),
    ).rejects.toBeTruthy();
    await expect(
      resetFacultyAccessDelegated(resetSupport, administratorTarget.id, "TemporaryPass!2026"),
    ).rejects.toBeTruthy();
  });

  it("reuses durable activation resend and rejects unauthorized requests", async () => {
    const notification = await resendFacultyActivation(lifecycleSupport, activeA.id);
    expect(notification).toMatchObject({ userId: activeA.id, type: "ACTIVATION_RESEND" });
    await expect(resendFacultyActivation(ordinary, activeA.id)).rejects.toBeInstanceOf(
      FacultyLifecycleError,
    );
    expect(
      await prisma.auditLog.count({
        where: { action: "faculty.activation_resent", entityId: activeA.id },
      }),
    ).toBe(1);
  });

  it("enforces explicit account authorization for suspension and reactivation actions", async () => {
    await expect(getFacultyAccountAccess(lifecycleSupport, activeA.id)).resolves.toMatchObject({
      canSuspend: true,
      canReactivate: false,
    });
    await expect(
      suspendFaculty(lifecycleSupport, activeA.id, { reason: "Support test" }),
    ).resolves.toBeTruthy();
    await expect(
      suspendFaculty(lifecycleSupport, targetB.id, { reason: "Support test" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    await expect(
      suspendFaculty(ordinary, activeA.id, { reason: "Support test" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    await expect(
      reactivateFaculty(lifecycleSupport, suspendedA.id, { reason: "Support restore" }),
    ).resolves.toBeTruthy();
    expect(
      await prisma.auditLog.count({
        where: { action: { in: ["faculty.suspended", "faculty.reactivated"] } },
      }),
    ).toBeGreaterThanOrEqual(2);
  });
});
