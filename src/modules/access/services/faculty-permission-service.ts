import "server-only";

import { z } from "zod";

import {
  AuthorizationError,
  requireInternalActor,
  requireRole,
} from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export const permissionCatalogue = [
  {
    group: "Departments",
    permissions: [
      { key: "department.view", label: "View departments" },
      { key: "department.manage", label: "Manage departments" },
    ],
  },
  {
    group: "Faculty and students",
    permissions: [
      { key: "faculty.manage", label: "Manage faculty accounts" },
      { key: "faculty.password.reset", label: "Reset faculty passwords (scoped)" },
      { key: "faculty.suspend", label: "Suspend faculty accounts (scoped)" },
      { key: "faculty.reactivate", label: "Reactivate faculty accounts (scoped)" },
      { key: "faculty.suspension.view", label: "View faculty suspension history" },
      { key: "student.manage", label: "Manage student accounts" },
    ],
  },
  {
    group: "Badge library",
    permissions: [
      { key: "badge.proposal.review", label: "Review badge proposals" },
      { key: "badge.proposal.approve", label: "Approve badge proposals" },
      { key: "badge.proposal.reject", label: "Reject badge proposals" },
      { key: "badge.library.manage", label: "Manage badge library and versions" },
      { key: "badge.library.view", label: "View badge library" },
    ],
  },
  {
    group: "Credentials",
    permissions: [{ key: "credential.manage", label: "Manage and revoke credentials" }],
  },
  {
    group: "Monitoring and reports",
    permissions: [
      { key: "monitoring.view", label: "View badge issuance monitoring" },
      { key: "monitoring.remind", label: "Send manual badge issuance reminders" },
      { key: "monitoring.export", label: "Export monitoring reports" },
    ],
  },
  {
    group: "Course Catalog",
    permissions: [
      { key: "catalog.view", label: "View course catalog" },
      { key: "catalog.create", label: "Add courses" },
      { key: "catalog.edit", label: "Edit courses" },
      { key: "catalog.archive", label: "Archive or reopen courses" },
      { key: "catalog.delete", label: "Delete courses" },
    ],
  },
  {
    group: "Operations",
    permissions: [
      { key: "notifications.manage", label: "Manage notification retries" },
      { key: "audit.view", label: "View audit logs" },
      { key: "backup.manage", label: "Create, verify and restore-drill backups" },
      { key: "backup.view", label: "View backup history and schedule" },
      { key: "backup.download", label: "Download encrypted backup archives" },
      { key: "roles.manage", label: "Manage roles and permissions" },
    ],
  },
] as const;

export const allPermissions = permissionCatalogue.flatMap((group) =>
  group.permissions.map((permission) => permission.key),
) as string[];

export type PermissionKey = (typeof allPermissions)[number];
export type PermissionResource = {
  ownerUserId?: string | null;
  departmentId?: string | null;
  courseId?: string | null;
  courseIds?: string[];
  classId?: string | null;
};

const roleInputSchema = z.object({
  name: z.string().trim().min(2).max(191),
  slug: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and hyphens")
    .optional()
    .or(z.literal("")),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  permissions: z.array(z.string()).default([]),
});

const assignmentInputSchema = z.object({
  userId: z.string().trim().min(1),
  roleId: z.string().trim().min(1),
  scope: z.enum(["OWN", "DEPARTMENT", "COURSE", "CLASS", "SCHOOL"]),
  departmentId: z.string().trim().optional().or(z.literal("")),
  courseId: z.string().trim().optional().or(z.literal("")),
  classId: z.string().trim().optional().or(z.literal("")),
});

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function validPermissions(values: string[]) {
  const allowed = new Set(allPermissions);
  const unique = [...new Set(values)];
  const invalid = unique.filter((value) => !allowed.has(value));
  if (invalid.length) throw new Error(`Unknown permission: ${invalid.join(", ")}`);
  return unique;
}

export function isAdministrator(actor: Actor) {
  return actor.role === "ADMIN";
}

export async function hasPermission(
  actor: Actor | null | undefined,
  permission: PermissionKey | string,
  resource: PermissionResource = {},
) {
  const authenticated = requireInternalActor(actor);
  if (authenticated.role === "ADMIN") return true;
  if (authenticated.role !== "FACULTY" && authenticated.role !== "STAFF") return false;
  const [assignments, grants] = await Promise.all([
    prisma.facultyRoleAssignment.findMany({
      where: {
        userId: authenticated.id,
        role: { permissions: { some: { permission } } },
      },
      select: { scope: true, departmentId: true, courseId: true, classId: true },
    }),
    prisma.facultyPermissionGrant.findMany({
      where: { userId: authenticated.id, permission },
      select: { scope: true, departmentId: true, courseId: true, classId: true },
    }),
  ]);
  const entries = [...assignments, ...grants];
  if (!entries.length) return false;
  if (
    resource.ownerUserId === undefined &&
    resource.departmentId === undefined &&
    resource.courseId === undefined &&
    resource.classId === undefined
  ) {
    return true;
  }
  return entries.some((entry) => {
    if (entry.scope === "SCHOOL") return true;
    if (entry.scope === "OWN")
      return Boolean(resource.ownerUserId) && resource.ownerUserId === authenticated.id;
    if (entry.scope === "DEPARTMENT")
      return Boolean(resource.departmentId) && entry.departmentId === resource.departmentId;
    if (entry.scope === "COURSE")
      return Boolean(
        (resource.courseId && entry.courseId === resource.courseId) ||
        (entry.courseId && resource.courseIds?.includes(entry.courseId)),
      );
    if (entry.scope === "CLASS")
      return Boolean(resource.classId) && entry.classId === resource.classId;
    return false;
  });
}

export async function requirePermission(
  actor: Actor | null | undefined,
  permission: PermissionKey | string,
  resource: PermissionResource = {},
) {
  if (!(await hasPermission(actor, permission, resource))) {
    throw new AuthorizationError("You do not have permission to perform this action.");
  }
}

/**
 * Institution-wide resources (for example the shared course catalog) are only
 * granted through an explicit SCHOOL-scoped assignment. OWN, DEPARTMENT, COURSE
 * or CLASS scoped roles never silently widen to school-wide access.
 */
export async function hasInstitutionPermission(
  actor: Actor | null | undefined,
  permission: PermissionKey | string,
) {
  const authenticated = requireInternalActor(actor);
  if (authenticated.role === "ADMIN") return true;
  const [assignments, grants] = await Promise.all([
    prisma.facultyRoleAssignment.count({
      where: {
        userId: authenticated.id,
        scope: "SCHOOL",
        role: { permissions: { some: { permission } } },
      },
    }),
    prisma.facultyPermissionGrant.count({
      where: { userId: authenticated.id, permission, scope: "SCHOOL" },
    }),
  ]);
  return assignments + grants > 0;
}

export async function requireInstitutionPermission(
  actor: Actor | null | undefined,
  permission: PermissionKey | string,
) {
  if (!(await hasInstitutionPermission(actor, permission))) {
    throw new AuthorizationError("You do not have permission to perform this action.");
  }
}

export async function listFacultyRoles(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.facultyRole.findMany({
    include: {
      permissions: { select: { permission: true }, orderBy: { permission: "asc" } },
      _count: { select: { assignments: true } },
    },
    orderBy: [{ isProtected: "desc" }, { isSystem: "desc" }, { name: "asc" }],
  });
}

export async function createFacultyRole(actor: Actor, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = roleInputSchema.parse(raw);
  const permissions = validPermissions(input.permissions);
  const slug = input.slug ? input.slug : slugify(input.name);
  if (!slug) throw new Error("A valid role slug is required.");
  if (slug === "administrator") throw new Error("The Administrator role is protected.");
  try {
    return await prisma.$transaction(async (tx) => {
      const role = await tx.facultyRole.create({
        data: {
          name: input.name,
          slug,
          description: input.description || null,
          isSystem: false,
          isProtected: false,
          permissions: { create: permissions.map((permission) => ({ permission })) },
        },
        include: { permissions: true },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "role.created",
          entityType: "FacultyRole",
          entityId: role.id,
          contextJson: { slug, permissions: permissions.length },
        },
      });
      return role;
    });
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
      throw new Error("A role with this slug already exists.");
    }
    throw error;
  }
}

export async function updateFacultyRole(actor: Actor, roleId: string, raw: unknown) {
  requireRole(actor, "ADMIN");
  const role = await prisma.facultyRole.findUniqueOrThrow({ where: { id: roleId } });
  if (role.isProtected) throw new Error("Protected roles cannot be modified.");
  const input = roleInputSchema.parse(raw);
  const permissions = validPermissions(input.permissions);
  return prisma.$transaction(async (tx) => {
    await tx.facultyRolePermission.deleteMany({ where: { roleId } });
    const updated = await tx.facultyRole.update({
      where: { id: roleId },
      data: {
        name: role.isSystem ? role.name : input.name,
        description: input.description || null,
        permissions: { create: permissions.map((permission) => ({ permission })) },
      },
      include: { permissions: true },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "role.updated",
        entityType: "FacultyRole",
        entityId: roleId,
        contextJson: { permissions: permissions.length },
      },
    });
    return updated;
  });
}

export async function deleteFacultyRole(actor: Actor, roleId: string) {
  requireRole(actor, "ADMIN");
  const role = await prisma.facultyRole.findUniqueOrThrow({
    where: { id: roleId },
    include: { _count: { select: { assignments: true } } },
  });
  if (role.isProtected || role.isSystem) {
    throw new Error("System and protected roles cannot be deleted.");
  }
  if (role._count.assignments > 0) {
    throw new Error("This role is assigned to an account; revoke the assignments first.");
  }
  return prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "role.deleted",
        entityType: "FacultyRole",
        entityId: roleId,
      },
    });
    return tx.facultyRole.delete({ where: { id: roleId } });
  });
}

export async function listRoleAssignments(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.facultyRoleAssignment.findMany({
    include: {
      user: { select: { id: true, name: true, email: true, role: true, status: true } },
      role: { select: { id: true, name: true, slug: true, isProtected: true } },
      department: { select: { id: true, name: true, code: true } },
      course: { select: { id: true, code: true, title: true } },
    },
    orderBy: [{ createdAt: "desc" }],
  });
}

export async function listAssignableFaculty(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.user.findMany({
    where: { role: { in: ["FACULTY", "STAFF"] }, status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      facultyProfile: { select: { departmentId: true, department: { select: { name: true } } } },
      staffProfile: { select: { departmentId: true, department: { select: { name: true } } } },
    },
    orderBy: { name: "asc" },
  });
}

export async function assignFacultyRole(actor: Actor, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = assignmentInputSchema.parse(raw);
  const [user, role, department, course, classRecord] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: input.userId },
      select: { id: true, role: true, status: true },
    }),
    prisma.facultyRole.findUniqueOrThrow({ where: { id: input.roleId } }),
    input.departmentId
      ? prisma.department.findUniqueOrThrow({ where: { id: input.departmentId } })
      : Promise.resolve(null),
    input.courseId
      ? prisma.course.findUniqueOrThrow({ where: { id: input.courseId } })
      : Promise.resolve(null),
    input.classId
      ? prisma.class.findUniqueOrThrow({ where: { id: input.classId } })
      : Promise.resolve(null),
  ]);
  if ((user.role !== "FACULTY" && user.role !== "STAFF") || user.status !== "ACTIVE") {
    throw new Error("Delegated roles can only be assigned to active Faculty or Staff accounts.");
  }
  if (role.isProtected || role.slug === "administrator") {
    throw new Error("The Administrator role cannot be assigned through delegation.");
  }
  if (user.role === "STAFF" && input.scope === "CLASS") {
    throw new Error("Class-scoped roles require Faculty class ownership.");
  }
  if (input.scope === "DEPARTMENT" && !department) {
    throw new Error("A department is required for a department-scoped role.");
  }
  if (input.scope === "COURSE" && !course) {
    throw new Error("A course is required for a course-scoped role.");
  }
  if (input.scope === "CLASS" && !classRecord) {
    throw new Error("A class is required for a class-scoped role.");
  }
  if (input.scope !== "DEPARTMENT" && department) {
    throw new Error("A department is only valid for department-scoped roles.");
  }
  if (input.scope !== "COURSE" && course) {
    throw new Error("A course is only valid for course-scoped roles.");
  }
  if (input.scope !== "CLASS" && classRecord) {
    throw new Error("A class is only valid for class-scoped roles.");
  }
  if (department && department.status !== "ACTIVE") {
    throw new Error("Archived departments cannot be used for new role assignments.");
  }
  if (course && course.status !== "ACTIVE") {
    throw new Error("Archived courses cannot be used for new role assignments.");
  }
  if (classRecord && classRecord.status !== "ACTIVE") {
    throw new Error("Archived classes cannot be used for new role assignments.");
  }
  const existing = await prisma.facultyRoleAssignment.findFirst({
    where: {
      userId: input.userId,
      roleId: input.roleId,
      scope: input.scope,
      departmentId: input.scope === "DEPARTMENT" ? input.departmentId : null,
      courseId: input.scope === "COURSE" ? input.courseId : null,
      classId: input.scope === "CLASS" ? input.classId : null,
    },
  });
  if (existing) throw new Error("This role is already assigned with the same scope.");
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.facultyRoleAssignment.create({
      data: {
        userId: input.userId,
        roleId: input.roleId,
        scope: input.scope,
        departmentId: input.scope === "DEPARTMENT" ? input.departmentId : null,
        courseId: input.scope === "COURSE" ? input.courseId : null,
        classId: input.scope === "CLASS" ? input.classId : null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "role.assigned",
        entityType: "FacultyRoleAssignment",
        entityId: assignment.id,
        contextJson: {
          userId: input.userId,
          roleId: input.roleId,
          scope: input.scope,
          departmentId: input.departmentId || null,
          courseId: input.courseId || null,
        },
      },
    });
    return assignment;
  });
}

export async function revokeFacultyRole(actor: Actor, assignmentId: string) {
  requireRole(actor, "ADMIN");
  const assignment = await prisma.facultyRoleAssignment.findUniqueOrThrow({
    where: { id: assignmentId },
    select: {
      id: true,
      userId: true,
      roleId: true,
      scope: true,
      departmentId: true,
      courseId: true,
    },
  });
  return prisma.$transaction(async (tx) => {
    await tx.facultyRoleAssignment.delete({ where: { id: assignmentId } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "role.revoked",
        entityType: "FacultyRoleAssignment",
        entityId: assignmentId,
        contextJson: assignment,
      },
    });
    return assignment;
  });
}

export async function getEffectivePermissions(actor: Actor, userId?: string) {
  const authenticated = requireInternalActor(actor);
  const targetId = userId ?? authenticated.id;
  if (targetId !== authenticated.id) requireRole(authenticated, "ADMIN");
  const [assignments, grants] = await Promise.all([
    prisma.facultyRoleAssignment.findMany({
      where: { userId: targetId },
      include: {
        role: { include: { permissions: { select: { permission: true } } } },
        department: { select: { id: true, name: true } },
        course: { select: { id: true, code: true, title: true } },
        class: { select: { id: true, courseCode: true, section: true } },
      },
      orderBy: [{ role: { name: "asc" } }, { scope: "asc" }],
    }),
    prisma.facultyPermissionGrant.findMany({
      where: { userId: targetId },
      include: {
        department: { select: { id: true, name: true } },
        course: { select: { id: true, code: true, title: true } },
        class: { select: { id: true, courseCode: true, section: true } },
      },
      orderBy: [{ permission: "asc" }],
    }),
  ]);
  return [
    ...assignments.map((assignment) => ({
      assignmentId: assignment.id,
      role: assignment.role.name,
      roleId: assignment.role.id,
      scope: assignment.scope,
      department: assignment.department,
      course: assignment.course,
      class: assignment.class,
      permissions: assignment.role.permissions.map((permission) => permission.permission),
    })),
    ...grants.map((grant) => ({
      assignmentId: grant.id,
      role: "Individual grant",
      roleId: null,
      scope: grant.scope,
      department: grant.department,
      course: grant.course,
      class: grant.class,
      permissions: [grant.permission],
    })),
  ];
}

export async function getReviewScope(actor: Actor) {
  const staff = requireInternalActor(actor);
  if (staff.role === "ADMIN") {
    return {
      school: true,
      departmentIds: [] as string[],
      courseIds: [] as string[],
      own: true,
      any: true,
    };
  }
  const assignments = await prisma.facultyRoleAssignment.findMany({
    where: {
      userId: staff.id,
      role: { permissions: { some: { permission: "badge.proposal.review" } } },
    },
    select: { scope: true, departmentId: true, courseId: true },
  });
  const departmentIds = [
    ...new Set(
      assignments
        .map((assignment) => assignment.departmentId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const courseIds = [
    ...new Set(
      assignments
        .map((assignment) => assignment.courseId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  return {
    school: assignments.some((assignment) => assignment.scope === "SCHOOL"),
    departmentIds,
    courseIds,
    own: assignments.some((assignment) => assignment.scope === "OWN"),
    any: assignments.length > 0,
  };
}

export async function listAssignableClasses(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.class.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    select: {
      id: true,
      courseCode: true,
      title: true,
      section: true,
      academicYear: true,
      owner: { select: { name: true } },
    },
    orderBy: [{ courseCode: "asc" }, { section: "asc" }],
    take: 500,
  });
}

export type PermissionScope = {
  school: boolean;
  departmentIds: string[];
  courseIds: string[];
  classIds: string[];
  own: boolean;
  any: boolean;
};

type PermissionScopeEntry = {
  scope: "OWN" | "DEPARTMENT" | "COURSE" | "CLASS" | "SCHOOL";
  departmentId: string | null;
  courseId: string | null;
  classId: string | null;
};

function scopeFromEntries(entries: PermissionScopeEntry[]): PermissionScope {
  return {
    school: entries.some((entry) => entry.scope === "SCHOOL"),
    departmentIds: [
      ...new Set(
        entries
          .map((entry) => entry.departmentId)
          .filter((value): value is string => Boolean(value)),
      ),
    ],
    courseIds: [
      ...new Set(
        entries.map((entry) => entry.courseId).filter((value): value is string => Boolean(value)),
      ),
    ],
    classIds: [
      ...new Set(
        entries.map((entry) => entry.classId).filter((value): value is string => Boolean(value)),
      ),
    ],
    own: entries.some((entry) => entry.scope === "OWN"),
    any: entries.length > 0,
  };
}

export async function getPermissionScopes(
  actor: Actor,
  permissions: string[],
): Promise<Record<string, PermissionScope>> {
  const staff = requireInternalActor(actor);
  const keys = [...new Set(permissions)];
  if (staff.role === "ADMIN") {
    const scope = {
      school: true,
      departmentIds: [] as string[],
      courseIds: [] as string[],
      classIds: [] as string[],
      own: true,
      any: true,
    };
    return Object.fromEntries(keys.map((key) => [key, { ...scope }]));
  }
  const [assignments, grants] = await Promise.all([
    prisma.facultyRoleAssignment.findMany({
      where: {
        userId: staff.id,
        role: { permissions: { some: { permission: { in: keys } } } },
      },
      select: {
        scope: true,
        departmentId: true,
        courseId: true,
        classId: true,
        role: { select: { permissions: { select: { permission: true } } } },
      },
    }),
    prisma.facultyPermissionGrant.findMany({
      where: { userId: staff.id, permission: { in: keys } },
      select: {
        permission: true,
        scope: true,
        departmentId: true,
        courseId: true,
        classId: true,
      },
    }),
  ]);
  const entries = new Map<string, PermissionScopeEntry[]>(keys.map((key) => [key, []]));
  for (const assignment of assignments) {
    for (const permission of assignment.role.permissions) {
      if (!entries.has(permission.permission)) continue;
      entries.get(permission.permission)!.push({
        scope: assignment.scope,
        departmentId: assignment.departmentId,
        courseId: assignment.courseId,
        classId: assignment.classId,
      });
    }
  }
  for (const grant of grants) {
    entries.get(grant.permission)?.push({
      scope: grant.scope,
      departmentId: grant.departmentId,
      courseId: grant.courseId,
      classId: grant.classId,
    });
  }
  return Object.fromEntries(keys.map((key) => [key, scopeFromEntries(entries.get(key) ?? [])]));
}

export async function getPermissionScope(actor: Actor, permission: string) {
  const scopes = await getPermissionScopes(actor, [permission]);
  return scopes[permission]!;
}
