import "server-only";

import { hash } from "argon2";
import { z } from "zod";

import {
  allPermissions,
  getEffectivePermissions,
  getPermissionScope,
  requirePermission,
} from "@/modules/access/services/faculty-permission-service";
import { requireRole, requireStaff } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { consumeRateLimit } from "@/platform/security/shared-rate-limit";

export const delegationInputSchema = z.object({
  roleIds: z.array(z.string()).default([]),
  permissions: z.array(z.string()).default([]),
  scope: z.enum(["OWN", "DEPARTMENT", "COURSE", "CLASS", "SCHOOL"]).default("OWN"),
  departmentId: z.string().trim().optional().or(z.literal("")),
  courseId: z.string().trim().optional().or(z.literal("")),
  classId: z.string().trim().optional().or(z.literal("")),
});

export type DelegationInput = z.infer<typeof delegationInputSchema>;

function validPermissions(values: string[]) {
  const allowed = new Set(allPermissions);
  const unique = [...new Set(values)];
  const invalid = unique.filter((value) => !allowed.has(value));
  if (invalid.length) throw new Error(`Unknown permission: ${invalid.join(", ")}`);
  return unique;
}

async function validateScope(
  input: DelegationInput,
  tx: Pick<typeof prisma, "department" | "course" | "class">,
) {
  const department = input.departmentId
    ? await tx.department.findUniqueOrThrow({ where: { id: input.departmentId } })
    : null;
  const course = input.courseId
    ? await tx.course.findUniqueOrThrow({ where: { id: input.courseId } })
    : null;
  const classRecord = input.classId
    ? await tx.class.findUniqueOrThrow({ where: { id: input.classId } })
    : null;
  if (input.scope === "DEPARTMENT" && !department) {
    throw new Error("A department is required for a department-scoped delegation.");
  }
  if (input.scope === "COURSE" && !course) {
    throw new Error("A course is required for a course-scoped delegation.");
  }
  if (input.scope === "CLASS" && !classRecord) {
    throw new Error("A class is required for a class-scoped delegation.");
  }
  if (input.scope !== "DEPARTMENT" && department) {
    throw new Error("A department is only valid for department-scoped delegation.");
  }
  if (input.scope !== "COURSE" && course) {
    throw new Error("A course is only valid for course-scoped delegation.");
  }
  if (input.scope !== "CLASS" && classRecord) {
    throw new Error("A class is only valid for class-scoped delegation.");
  }
  if (department && department.status !== "ACTIVE") {
    throw new Error("Archived departments cannot receive new delegations.");
  }
  if (course && course.status !== "ACTIVE") {
    throw new Error("Archived courses cannot receive new delegations.");
  }
  if (classRecord && classRecord.status !== "ACTIVE") {
    throw new Error("Archived classes cannot receive new delegations.");
  }
  return {
    departmentId: department?.id ?? null,
    courseId: course?.id ?? null,
    classId: classRecord?.id ?? null,
  };
}

export async function applyDelegation(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  userId: string,
  actorId: string,
  raw: DelegationInput,
) {
  const input = delegationInputSchema.parse(raw);
  const roleIds = [...new Set(input.roleIds)];
  const permissions = validPermissions(input.permissions);
  const roles = roleIds.length
    ? await tx.facultyRole.findMany({ where: { id: { in: roleIds } } })
    : [];
  if (roles.length !== roleIds.length) throw new Error("One or more roles were not found.");
  if (roles.some((role) => role.isProtected || role.slug === "administrator")) {
    throw new Error("The Administrator role cannot be delegated.");
  }
  const { departmentId, courseId, classId } = await validateScope(input, tx);
  await tx.facultyRoleAssignment.deleteMany({ where: { userId } });
  await tx.facultyPermissionGrant.deleteMany({ where: { userId } });
  if (roles.length) {
    await tx.facultyRoleAssignment.createMany({
      data: roles.map((role) => ({
        userId,
        roleId: role.id,
        scope: input.scope,
        departmentId,
        courseId,
        classId,
      })),
    });
  }
  if (permissions.length) {
    await tx.facultyPermissionGrant.createMany({
      data: permissions.map((permission) => ({
        userId,
        permission,
        scope: input.scope,
        departmentId,
        courseId,
        classId,
      })),
    });
  }
  await tx.auditLog.create({
    data: {
      actorUserId: actorId,
      action: "faculty.delegation_updated",
      entityType: "User",
      entityId: userId,
      contextJson: {
        roles: roles.length,
        permissions: permissions.length,
        scope: input.scope,
        departmentId,
        courseId,
        classId,
      },
    },
  });
}

export async function getFacultyDelegation(actor: Actor, userId: string) {
  requireRole(actor, "ADMIN");
  const [user, effective] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        facultyProfile: { select: { department: { select: { id: true, name: true } } } },
      },
    }),
    getEffectivePermissions(actor, userId),
  ]);
  return { user, effective };
}

export async function replaceFacultyDelegation(actor: Actor, userId: string, raw: DelegationInput) {
  requireRole(actor, "ADMIN");
  const target = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, role: true, status: true },
  });
  if (target.role !== "FACULTY") throw new Error("Delegations can only target faculty accounts.");
  if (target.status === "DELETED") throw new Error("The faculty account is deleted.");
  return prisma.$transaction(async (tx) => {
    await applyDelegation(tx, userId, actor.id, raw);
    return getEffectivePermissions(actor, userId);
  });
}

export async function listFacultyAccessTargets(actor: Actor) {
  const staff = requireStaff(actor);
  const scope = await getPermissionScope(staff, "faculty.password.reset");
  if (!scope.any) return [];
  if (scope.school) {
    return prisma.user.findMany({
      where: { role: "FACULTY", status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        email: true,
        facultyProfile: { select: { department: { select: { name: true } } } },
      },
      orderBy: { name: "asc" },
      take: 500,
    });
  }
  return prisma.user.findMany({
    where: {
      role: "FACULTY",
      status: "ACTIVE",
      OR: [
        ...(scope.departmentIds.length
          ? [{ facultyProfile: { departmentId: { in: scope.departmentIds } } }]
          : []),
        ...(scope.courseIds.length
          ? [{ ownedClasses: { some: { courseId: { in: scope.courseIds } } } }]
          : []),
        ...(scope.classIds.length
          ? [{ ownedClasses: { some: { id: { in: scope.classIds } } } }]
          : []),
      ],
    },
    select: {
      id: true,
      name: true,
      email: true,
      facultyProfile: { select: { department: { select: { name: true } } } },
    },
    orderBy: { name: "asc" },
    take: 500,
  });
}

export async function resetFacultyAccessDelegated(
  actor: Actor,
  targetUserId: string,
  password: string,
) {
  const staff = requireStaff(actor);
  const temporaryPassword = z.string().min(14).max(200).parse(password);
  const target = await prisma.user.findUniqueOrThrow({
    where: { id: targetUserId },
    select: {
      id: true,
      role: true,
      status: true,
      facultyProfile: { select: { departmentId: true } },
      ownedClasses: { select: { courseId: true } },
    },
  });
  if (target.role !== "FACULTY") {
    throw new Error("Only faculty accounts can be reset through delegated support.");
  }
  if (target.status === "DELETED") throw new Error("The faculty account is deleted.");
  await requirePermission(staff, "faculty.password.reset", {
    ownerUserId: target.id,
    departmentId: target.facultyProfile?.departmentId ?? null,
    courseIds: [
      ...new Set(
        target.ownedClasses
          .map((classRecord) => classRecord.courseId)
          .filter((value): value is string => Boolean(value)),
      ),
    ],
  });
  const limit = await consumeRateLimit({
    policy: "reset",
    key: `faculty-password-reset:${staff.id}:${target.id}`,
  });
  if (!limit.allowed) {
    throw new Error("Too many password reset attempts. Try again later.");
  }
  const passwordHash = await hash(temporaryPassword, { type: 2 });
  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId, role: "FACULTY", status: { not: "DELETED" } },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    await tx.session.deleteMany({ where: { userId: targetUserId } });
    await tx.passwordResetToken.deleteMany({ where: { userId: targetUserId } });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "faculty.access_reset_delegated",
        entityType: "User",
        entityId: targetUserId,
      },
    });
    return { userId: targetUserId };
  });
}
