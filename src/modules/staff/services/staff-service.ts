import "server-only";

import { randomBytes } from "node:crypto";

import { Prisma } from "@prisma/client";
import { hash } from "argon2";
import { z } from "zod";

import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { validateDepartmentAssignment } from "@/modules/departments/services/department-service";
import { queueFacultyNotification } from "@/modules/faculty/services/faculty-notification-service";
import { resetFacultyPasswordAndQueueEmail } from "@/modules/faculty/services/faculty-password-reset-service";
import { prisma } from "@/platform/db/prisma";

export const staffPageSizes = [10, 25, 50] as const;
export type StaffPageSize = (typeof staffPageSizes)[number];
export type StaffListStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";
export type StaffAccessStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";

const scopeEnum = z.enum(["OWN", "DEPARTMENT", "COURSE", "SCHOOL"]);

const profileFields = {
  designation: z.string().trim().max(191).optional().or(z.literal("")),
  departmentId: z.string().trim().max(191).optional().or(z.literal("")),
};

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(95),
  lastName: z.string().trim().min(1).max(95),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  designation: profileFields.designation,
  departmentId: profileFields.departmentId,
  roleIds: z.array(z.string()).optional().default([]),
  scope: scopeEnum.optional().default("SCHOOL"),
  scopeDepartmentId: z.string().trim().optional().or(z.literal("")),
  scopeCourseId: z.string().trim().optional().or(z.literal("")),
});

const editSchema = z.object({
  firstName: z.string().trim().min(1).max(95),
  lastName: z.string().trim().min(1).max(95),
  email: z.email().transform((value) => value.trim().toLowerCase()),
  designation: profileFields.designation,
  departmentId: profileFields.departmentId,
});

const roleAssignmentSchema = z.object({
  roleIds: z.array(z.string()).default([]),
  scope: scopeEnum.default("SCHOOL"),
  departmentId: z.string().trim().optional().or(z.literal("")),
  courseId: z.string().trim().optional().or(z.literal("")),
});

export type StaffRoleAssignmentInput = z.infer<typeof roleAssignmentSchema>;

export class StaffConflictError extends Error {
  constructor(
    public readonly field: "email",
    message: string,
  ) {
    super(message);
    this.name = "StaffConflictError";
  }
}

const nullable = (value?: string) => value || null;
const fullName = (firstName: string, lastName: string) =>
  `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, " ");

async function validateScope(
  input: StaffRoleAssignmentInput,
  db: Pick<typeof prisma, "department" | "course"> = prisma,
) {
  const department = input.departmentId
    ? await db.department.findUniqueOrThrow({ where: { id: input.departmentId } })
    : null;
  const course = input.courseId
    ? await db.course.findUniqueOrThrow({ where: { id: input.courseId } })
    : null;
  if (input.scope === "DEPARTMENT" && !department) {
    throw new Error("A department is required for a department-scoped role assignment.");
  }
  if (input.scope === "COURSE" && !course) {
    throw new Error("A course is required for a course-scoped role assignment.");
  }
  if (input.scope !== "DEPARTMENT" && department) {
    throw new Error("A department is only valid for department-scoped role assignments.");
  }
  if (input.scope !== "COURSE" && course) {
    throw new Error("A course is only valid for course-scoped role assignments.");
  }
  if (department && department.status !== "ACTIVE") {
    throw new Error("Archived departments cannot be used for new role assignments.");
  }
  if (course && course.status !== "ACTIVE") {
    throw new Error("Archived courses cannot be used for new role assignments.");
  }
  return { departmentId: department?.id ?? null, courseId: course?.id ?? null };
}

async function loadAssignableRoles(roleIds: string[], db: typeof prisma = prisma) {
  const unique = [...new Set(roleIds)];
  const roles = unique.length
    ? await db.facultyRole.findMany({ where: { id: { in: unique } } })
    : [];
  if (roles.length !== unique.length) throw new Error("One or more roles were not found.");
  if (roles.some((role) => role.isProtected || role.slug === "administrator")) {
    throw new Error("The Administrator role cannot be delegated.");
  }
  return roles;
}

async function replaceAssignments(
  tx: Prisma.TransactionClient,
  userId: string,
  roles: Array<{ id: string }>,
  scope: StaffRoleAssignmentInput,
  departmentId: string | null,
  courseId: string | null,
) {
  await tx.facultyRoleAssignment.deleteMany({ where: { userId } });
  if (!roles.length) return;
  await tx.facultyRoleAssignment.createMany({
    data: roles.map((role) => ({
      userId,
      roleId: role.id,
      scope: scope.scope,
      departmentId,
      courseId,
      classId: null,
    })),
  });
}

export type StaffListSort = "name" | "status" | "designation";

function staffOrderBy(sort: StaffListSort): Prisma.UserOrderByWithRelationInput[] {
  if (sort === "status") return [{ status: "asc" }, { name: "asc" }, { id: "asc" }];
  if (sort === "designation") {
    return [{ staffProfile: { designation: "asc" } }, { name: "asc" }, { id: "asc" }];
  }
  return [{ name: "asc" }, { id: "asc" }];
}

const assignmentInclude = {
  facultyRoleAssignments: {
    include: {
      role: { select: { id: true, name: true, slug: true } },
      department: { select: { id: true, name: true } },
      course: { select: { id: true, code: true, title: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.UserInclude;

export async function listStaff(
  actor: Actor,
  options: {
    query?: string;
    status?: StaffListStatus;
    roleId?: string;
    sort?: StaffListSort;
    page?: number;
    pageSize?: StaffPageSize;
  } = {},
) {
  requireRole(actor, "ADMIN");
  const pageSize = staffPageSizes.includes(options.pageSize ?? 10) ? (options.pageSize ?? 10) : 10;
  const sort = options.sort ?? "name";
  const query = options.query?.trim() ?? "";
  const where: Prisma.UserWhereInput = {
    role: "STAFF",
    ...(options.status
      ? { status: options.status }
      : { status: { in: ["ACTIVE", "INACTIVE", "SUSPENDED"] } }),
    ...(query
      ? {
          OR: [
            { name: { contains: query } },
            { email: { contains: query } },
            { staffProfile: { designation: { contains: query } } },
            { staffProfile: { department: { name: { contains: query } } } },
          ],
        }
      : {}),
    ...(options.roleId ? { facultyRoleAssignments: { some: { roleId: options.roleId } } } : {}),
  };
  const total = await prisma.user.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, options.page ?? 1), pageCount);
  const items = await prisma.user.findMany({
    where,
    include: {
      staffProfile: { include: { department: true } },
      ...assignmentInclude,
      facultyActivationTokens: {
        where: { usedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true, expiresAt: true },
        take: 1,
      },
      facultyNotifications: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { type: true, status: true, createdAt: true },
      },
    },
    orderBy: staffOrderBy(sort),
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    items,
    page,
    pageSize,
    pageCount,
    total,
    hasNext: page < pageCount,
    hasPrevious: page > 1,
  };
}

export async function getStaff(actor: Actor, userId: string) {
  requireRole(actor, "ADMIN");
  return prisma.user.findFirstOrThrow({
    where: { id: userId, role: "STAFF" },
    include: {
      staffProfile: { include: { department: true } },
      ...assignmentInclude,
    },
  });
}

export async function createStaffAccount(actor: Actor, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = createSchema.parse(raw);
  const existing = await prisma.user.findUnique({
    where: { normalizedEmail: input.email },
    select: { id: true },
  });
  if (existing) {
    throw new StaffConflictError("email", "An account with this email already exists.");
  }
  const departmentId = await validateDepartmentAssignment(input.departmentId);
  const scope: StaffRoleAssignmentInput = {
    roleIds: input.roleIds,
    scope: input.scope,
    departmentId: input.scopeDepartmentId,
    courseId: input.scopeCourseId,
  };
  const roles = await loadAssignableRoles(scope.roleIds);
  const resolvedScope = await validateScope(scope);
  const passwordHash = await hash(randomBytes(32).toString("base64url"), { type: 2 });
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: fullName(input.firstName, input.lastName),
        email: input.email,
        normalizedEmail: input.email,
        passwordHash,
        role: "STAFF",
        status: "ACTIVE",
        mustChangePassword: true,
        loginStatus: "CONFIRMED_NEVER",
        staffProfile: {
          create: {
            designation: nullable(input.designation),
            ...(departmentId ? { department: { connect: { id: departmentId } } } : {}),
          },
        },
      },
    });
    await replaceAssignments(
      tx,
      user.id,
      roles,
      scope,
      resolvedScope.departmentId,
      resolvedScope.courseId,
    );
    const department = departmentId
      ? await tx.department.findUnique({ where: { id: departmentId }, select: { name: true } })
      : null;
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "staff.created",
        entityType: "User",
        entityId: user.id,
        contextJson: { roles: roles.length, scope: scope.scope },
      },
    });
    await queueFacultyNotification(tx, {
      userId: user.id,
      type: "WELCOME",
      actorUserId: actor.id,
      dedupeKey: `staff:welcome:${user.id}`,
      departmentName: department?.name ?? null,
      roleSummary: roles.map((role) => role.name).join(", ") || "Staff",
      audience: "STAFF",
    });
    return user;
  });
}

export async function editStaffAccount(actor: Actor, userId: string, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = editSchema.parse(raw);
  const existingEmail = await prisma.user.findFirst({
    where: { normalizedEmail: input.email, id: { not: userId } },
    select: { id: true },
  });
  if (existingEmail) {
    throw new StaffConflictError("email", "An account with this email already exists.");
  }
  const current = await prisma.staffProfile.findUnique({
    where: { userId },
    select: { departmentId: true },
  });
  const departmentId = await validateDepartmentAssignment(
    input.departmentId,
    current?.departmentId,
  );
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId, role: "STAFF", status: { not: "DELETED" } },
      data: {
        name: fullName(input.firstName, input.lastName),
        email: input.email,
        normalizedEmail: input.email,
        staffProfile: {
          upsert: {
            create: {
              designation: nullable(input.designation),
              ...(departmentId ? { department: { connect: { id: departmentId } } } : {}),
            },
            update: {
              designation: nullable(input.designation),
              department: departmentId ? { connect: { id: departmentId } } : { disconnect: true },
            },
          },
        },
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "staff.updated",
        entityType: "User",
        entityId: userId,
      },
    });
    return user;
  });
}

const accessAuditAction: Record<StaffAccessStatus, string> = {
  ACTIVE: "staff.reactivated",
  INACTIVE: "staff.deactivated",
  SUSPENDED: "staff.suspended",
};

export async function setStaffStatus(actor: Actor, userId: string, status: StaffAccessStatus) {
  requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId, role: "STAFF", status: { not: "DELETED" } },
      data: { status, sessionVersion: { increment: 1 } },
    });
    if (status !== "ACTIVE") {
      await tx.session.deleteMany({ where: { userId } });
      await tx.facultyActivationToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
    }
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: accessAuditAction[status],
        entityType: "User",
        entityId: userId,
        contextJson: { status },
      },
    });
    return user;
  });
}

export async function resetStaffAccess(actor: Actor, userId: string) {
  const administrator = requireRole(actor, "ADMIN");
  const target = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true },
  });
  if (target.role !== "STAFF") throw new Error("Staff account not found.");
  return resetFacultyPasswordAndQueueEmail(administrator, userId, "staff.access_reset");
}

export async function replaceStaffRoles(actor: Actor, userId: string, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = roleAssignmentSchema.parse(raw);
  const target = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true, status: true },
  });
  if (target.role !== "STAFF") throw new Error("Staff account not found.");
  const roles = await loadAssignableRoles(input.roleIds);
  const resolvedScope = await validateScope(input);
  return prisma.$transaction(async (tx) => {
    await replaceAssignments(
      tx,
      userId,
      roles,
      input,
      resolvedScope.departmentId,
      resolvedScope.courseId,
    );
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "staff.roles_updated",
        entityType: "User",
        entityId: userId,
        contextJson: {
          roleIds: roles.map((role) => role.id),
          scope: input.scope,
          departmentId: resolvedScope.departmentId,
          courseId: resolvedScope.courseId,
        },
      },
    });
    return { count: roles.length };
  });
}
