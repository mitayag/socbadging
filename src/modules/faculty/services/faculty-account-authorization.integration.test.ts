import { randomUUID } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  grantAccountAuthorizationAction,
  suspendFacultyAction,
} from "@/app/faculty/[userId]/suspension/actions";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  FacultyLifecycleError,
  facultyAccountPermissionKeys,
  getFacultyAccountAccess,
  grantFacultyAccountAuthorization,
  listFacultyAccountAuthorizations,
  listFacultySuspensionHistory,
  reactivateFaculty,
  revokeFacultyAccountAuthorization,
  suspendFaculty,
  type FacultyAccountPermission,
} from "./faculty-lifecycle-service";

const mocks = vi.hoisted(() => ({ cookies: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const noAccess = {
  canAccess: false,
  canSuspend: false,
  canReactivate: false,
  canViewHistory: false,
};
const fullAccess = {
  canAccess: true,
  canSuspend: true,
  canReactivate: true,
  canViewHistory: true,
};

let suffix = "";
let departmentId = "";
let customRoleId = "";
let admin: Actor;
let chair: Actor;
let coordinator: Actor;
let target: Actor;
let sameDepartmentOutsider: Actor;
let standard: Actor;
let protectedAdmin: Actor;
let userIds: string[] = [];

async function createUser(label: string, role: "ADMIN" | "FACULTY"): Promise<Actor> {
  const id = `s8j8-account-${label}-${suffix}`;
  const email = `${id}@example.test`;
  const user = await prisma.user.create({
    data: {
      id,
      name: `S8J8 Account ${label} ${suffix}`,
      email,
      normalizedEmail: email,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
      loginStatus: "PREVIOUSLY_LOGGED_IN",
      ...(role === "FACULTY"
        ? {
            facultyProfile: {
              create: { departmentId, employeeId: `${id}-employee` },
            },
          }
        : {}),
    },
  });
  userIds.push(user.id);
  return { id: user.id, name: user.name, email: user.email, role };
}

async function grantTo(
  actor: Actor,
  permission: FacultyAccountPermission,
  targetUserId = target.id,
) {
  return grantFacultyAccountAuthorization(admin, {
    actorUserId: actor.id,
    targetUserId,
    permission,
  });
}

beforeEach(async () => {
  suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  departmentId = `s8j8-account-department-${suffix}`;
  customRoleId = `s8j8-account-role-${suffix}`;
  userIds = [];
  mocks.cookies.mockReset();
  mocks.cookies.mockResolvedValue({ get: () => undefined });

  await prisma.department.create({
    data: {
      id: departmentId,
      name: `S8J8 Account Department ${suffix}`,
      normalizedName: `s8j8 account department ${suffix}`,
    },
  });
  admin = await createUser("admin", "ADMIN");
  chair = await createUser("chair", "FACULTY");
  coordinator = await createUser("coordinator", "FACULTY");
  target = await createUser("target", "FACULTY");
  sameDepartmentOutsider = await createUser("same-department-outsider", "FACULTY");
  standard = await createUser("standard", "FACULTY");
  protectedAdmin = await createUser("protected-admin", "ADMIN");

  const [departmentChairRole, programCoordinatorRole] = await Promise.all([
    prisma.facultyRole.findUniqueOrThrow({ where: { slug: "department-chair" } }),
    prisma.facultyRole.findUniqueOrThrow({ where: { slug: "program-coordinator" } }),
  ]);
  await prisma.facultyRole.create({
    data: {
      id: customRoleId,
      slug: `s8j8-account-access-${suffix}`,
      name: `S8J8 Delegated Account Access ${suffix}`,
      isSystem: false,
      isProtected: false,
      permissions: {
        create: facultyAccountPermissionKeys.map((permission) => ({ permission })),
      },
    },
  });
  await prisma.facultyRoleAssignment.createMany({
    data: [
      {
        userId: chair.id,
        roleId: departmentChairRole.id,
        scope: "DEPARTMENT",
        departmentId,
      },
      {
        userId: chair.id,
        roleId: customRoleId,
        scope: "DEPARTMENT",
        departmentId,
      },
      {
        userId: coordinator.id,
        roleId: programCoordinatorRole.id,
        scope: "DEPARTMENT",
        departmentId,
      },
      {
        userId: coordinator.id,
        roleId: customRoleId,
        scope: "DEPARTMENT",
        departmentId,
      },
    ],
  });
});

afterEach(async () => {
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
    where: {
      OR: [{ userId: { in: userIds } }, { createdByUserId: { in: userIds } }],
    },
  });
  await prisma.facultySuspensionHistory.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { actorUserId: { in: userIds } }] },
  });
  await prisma.facultyActivationToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.facultyRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.facultyRolePermission.deleteMany({ where: { roleId: customRoleId } });
  await prisma.facultyRole.deleteMany({ where: { id: customRoleId } });
  await prisma.facultyProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { id: departmentId } });
});

describe("FR-S8-010 faculty account authorization (MariaDB)", () => {
  it("01 grants confidential-history view access", async () => {
    await suspendFaculty(admin, target.id, { reason: "History viewing fixture" });
    const authorization = await grantTo(chair, "faculty.suspension.view");

    expect(authorization.permission).toBe("faculty.suspension.view");
    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual({
      canAccess: true,
      canSuspend: false,
      canReactivate: false,
      canViewHistory: true,
    });
    const history = await listFacultySuspensionHistory(chair, target.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ action: "SUSPENDED", actorUserId: admin.id });
  });

  it("02 grants suspension access", async () => {
    const authorization = await grantTo(chair, "faculty.suspend");

    expect(authorization).toMatchObject({
      actorUserId: chair.id,
      targetUserId: target.id,
      grantedByUserId: admin.id,
      permission: "faculty.suspend",
    });
    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual({
      canAccess: true,
      canSuspend: true,
      canReactivate: false,
      canViewHistory: false,
    });
  });

  it("03 grants reactivation access", async () => {
    const authorization = await grantTo(coordinator, "faculty.reactivate");

    expect(authorization).toMatchObject({
      actorUserId: coordinator.id,
      targetUserId: target.id,
      grantedByUserId: admin.id,
      permission: "faculty.reactivate",
    });
    await expect(getFacultyAccountAccess(coordinator, target.id)).resolves.toEqual({
      canAccess: true,
      canSuspend: false,
      canReactivate: true,
      canViewHistory: false,
    });
  });

  it("04 revokes all explicit account permissions", async () => {
    const authorizations = [];
    for (const permission of facultyAccountPermissionKeys) {
      authorizations.push(await grantTo(chair, permission));
    }
    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual(fullAccess);

    for (const authorization of authorizations) {
      await revokeFacultyAccountAuthorization(admin, authorization.id);
    }

    await expect(listFacultyAccountAuthorizations(admin, target.id)).resolves.toEqual([]);
    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual(noAccess);
    expect(
      await prisma.facultyAccountAuthorization.count({
        where: { id: { in: authorizations.map((authorization) => authorization.id) } },
      }),
    ).toBe(0);
  });

  it("05 gives Chairperson explicit account access through the seeded department-chair role", async () => {
    expect(
      await prisma.facultyRoleAssignment.findFirst({
        where: {
          userId: chair.id,
          role: { slug: "department-chair" },
          scope: "DEPARTMENT",
          departmentId,
        },
      }),
    ).not.toBeNull();
    for (const permission of facultyAccountPermissionKeys) {
      await grantTo(chair, permission);
    }

    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual(fullAccess);
  });

  it("06 gives Program Coordinator explicit account access through the seeded program-coordinator role", async () => {
    expect(
      await prisma.facultyRoleAssignment.findFirst({
        where: {
          userId: coordinator.id,
          role: { slug: "program-coordinator" },
          scope: "DEPARTMENT",
          departmentId,
        },
      }),
    ).not.toBeNull();
    for (const permission of facultyAccountPermissionKeys) {
      await grantTo(coordinator, permission);
    }

    await expect(getFacultyAccountAccess(coordinator, target.id)).resolves.toEqual(fullAccess);
  });

  it("07 allows delegated suspension without requiring confidential-history view", async () => {
    await grantTo(coordinator, "faculty.suspend");
    const access = await getFacultyAccountAccess(coordinator, target.id);
    expect(access).toMatchObject({ canAccess: true, canSuspend: true, canViewHistory: false });

    await suspendFaculty(coordinator, target.id, { reason: "Suspension without history view" });

    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
  });

  it("08 allows delegated reactivation with explicit authority", async () => {
    await grantTo(chair, "faculty.suspend");
    await grantTo(chair, "faculty.reactivate");
    await suspendFaculty(chair, target.id, { reason: "Delegated reactivation fixture" });

    await reactivateFaculty(chair, target.id, { reason: "Delegated reactivation authorized" });

    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
    const history = await listFacultySuspensionHistory(admin, target.id);
    expect(history.map((entry) => entry.action)).toEqual(["REACTIVATED", "SUSPENDED"]);
  });

  it("09 denies a same-department target without its own explicit account grant", async () => {
    await grantTo(coordinator, "faculty.suspend");
    await expect(getFacultyAccountAccess(coordinator, target.id)).resolves.toMatchObject({
      canSuspend: true,
    });
    await expect(getFacultyAccountAccess(coordinator, sameDepartmentOutsider.id)).resolves.toEqual(
      noAccess,
    );

    await expect(
      suspendFaculty(coordinator, sameDepartmentOutsider.id, {
        reason: "Unauthorized same-department target",
      }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: sameDepartmentOutsider.id } })).status,
    ).toBe("ACTIVE");
  });

  it("10 denies department scope without an explicit account grant", async () => {
    await expect(getFacultyAccountAccess(chair, target.id)).resolves.toEqual(noAccess);
    await expect(
      suspendFaculty(chair, target.id, { reason: "Department scope alone" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("11 denies access after the explicit authorization is revoked", async () => {
    const authorization = await grantTo(coordinator, "faculty.suspend");
    await revokeFacultyAccountAuthorization(admin, authorization.id);

    await expect(getFacultyAccountAccess(coordinator, target.id)).resolves.toEqual(noAccess);
    await expect(
      suspendFaculty(coordinator, target.id, { reason: "Revoked authorization attempt" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("12 denies standard faculty without role permission even when an account grant exists", async () => {
    const authorization = await grantTo(standard, "faculty.suspend");
    expect(
      await prisma.facultyAccountAuthorization.findUnique({ where: { id: authorization.id } }),
    ).not.toBeNull();

    await expect(getFacultyAccountAccess(standard, target.id)).resolves.toEqual(noAccess);
    await expect(
      suspendFaculty(standard, target.id, { reason: "Missing role permission attempt" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("13 denies self-suspension", async () => {
    await expect(getFacultyAccountAccess(chair, chair.id)).rejects.toBeInstanceOf(
      FacultyLifecycleError,
    );
    await expect(
      suspendFaculty(chair, chair.id, { reason: "Self-suspension attempt" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: chair.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("14 denies an ADMIN target for an Administrator actor", async () => {
    await expect(getFacultyAccountAccess(admin, protectedAdmin.id)).rejects.toBeInstanceOf(
      FacultyLifecycleError,
    );
    await expect(
      suspendFaculty(admin, protectedAdmin.id, { reason: "Protected administrator target" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: protectedAdmin.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("15 denies a higher-privileged ADMIN target for delegated faculty", async () => {
    await expect(getFacultyAccountAccess(coordinator, protectedAdmin.id)).rejects.toBeInstanceOf(
      FacultyLifecycleError,
    );
    await expect(
      suspendFaculty(coordinator, protectedAdmin.id, { reason: "Higher-privileged target" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: protectedAdmin.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("16 denies delegated reactivation of an Administrator-imposed suspension", async () => {
    await grantTo(coordinator, "faculty.reactivate");
    await suspendFaculty(admin, target.id, { reason: "Administrator-imposed suspension" });

    await expect(
      reactivateFaculty(coordinator, target.id, { reason: "Delegated override attempt" }),
    ).rejects.toBeInstanceOf(FacultyLifecycleError);

    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "SUSPENDED",
    );
    const history = await listFacultySuspensionHistory(admin, target.id);
    expect(history.map((entry) => entry.action)).toEqual(["SUSPENDED"]);
  });

  it("17 denies confidential history with an action-only grant while basic and action access remain", async () => {
    await grantTo(chair, "faculty.suspend");
    await suspendFaculty(chair, target.id, { reason: "Faculty-imposed history fixture" });
    await grantTo(coordinator, "faculty.reactivate");

    await expect(getFacultyAccountAccess(coordinator, target.id)).resolves.toEqual({
      canAccess: true,
      canSuspend: false,
      canReactivate: true,
      canViewHistory: false,
    });
    await expect(listFacultySuspensionHistory(coordinator, target.id)).rejects.toBeInstanceOf(
      FacultyLifecycleError,
    );
    await reactivateFaculty(coordinator, target.id, { reason: "Action-only access remains" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(
      "ACTIVE",
    );
  });

  it("18 denies direct unauthenticated server actions without changing records", async () => {
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    const suspendForm = new FormData();
    suspendForm.set("userId", target.id);
    suspendForm.set("reason", "Unauthenticated suspension attempt");
    const grantForm = new FormData();
    grantForm.set("actorUserId", coordinator.id);
    grantForm.set("targetUserId", target.id);
    grantForm.set("permission", "faculty.suspend");

    await expect(suspendFacultyAction(suspendForm)).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;/),
    });
    await expect(grantAccountAuthorizationAction(grantForm)).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;/),
    });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(after.status).toBe(before.status);
    expect(after.sessionVersion).toBe(before.sessionVersion);
    expect(
      await prisma.facultyAccountAuthorization.count({
        where: { actorUserId: coordinator.id, targetUserId: target.id },
      }),
    ).toBe(0);
    expect(await prisma.facultySuspensionHistory.count({ where: { userId: target.id } })).toBe(0);
    expect(await prisma.facultyNotification.count({ where: { userId: target.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { actorUserId: { in: userIds } } })).toBe(0);
  });

  it("19 audits all three grants and revokes with actor, entity, and permission context", async () => {
    const authorizations = [];
    for (const permission of facultyAccountPermissionKeys) {
      authorizations.push(await grantTo(coordinator, permission));
    }
    for (const authorization of authorizations) {
      await revokeFacultyAccountAuthorization(admin, authorization.id);
    }

    const logs = await prisma.auditLog.findMany({
      where: {
        actorUserId: admin.id,
        entityType: "FacultyAccountAuthorization",
        entityId: { in: authorizations.map((authorization) => authorization.id) },
        action: {
          in: ["faculty.account_authorization_granted", "faculty.account_authorization_revoked"],
        },
      },
    });
    expect(logs).toHaveLength(6);

    for (const [index, authorization] of authorizations.entries()) {
      const permission = facultyAccountPermissionKeys[index]!;
      const contextJson = {
        actorUserId: coordinator.id,
        targetUserId: target.id,
        permission,
      };
      expect(
        logs.find(
          (log) =>
            log.action === "faculty.account_authorization_granted" &&
            log.entityId === authorization.id,
        ),
      ).toMatchObject({
        actorUserId: admin.id,
        entityType: "FacultyAccountAuthorization",
        entityId: authorization.id,
        contextJson,
      });
      expect(
        logs.find(
          (log) =>
            log.action === "faculty.account_authorization_revoked" &&
            log.entityId === authorization.id,
        ),
      ).toMatchObject({
        actorUserId: admin.id,
        entityType: "FacultyAccountAuthorization",
        entityId: authorization.id,
        contextJson,
      });
    }
  });
});
