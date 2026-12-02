import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";

import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export const departmentPageSizes = [10, 25, 50] as const;
export type DepartmentPageSize = (typeof departmentPageSizes)[number];
export type DepartmentSort = "name" | "code" | "status" | "updated";
export type DepartmentListStatus = "ACTIVE" | "ARCHIVED";

const departmentInputSchema = z.object({
  name: z.string().trim().min(2).max(191),
  code: z.string().trim().max(50).optional().or(z.literal("")),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  headUserId: z.string().trim().max(191).optional().or(z.literal("")),
});

export function normalizeDepartmentCode(code: string) {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

function normalizeName(name: string) {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function orderBy(sort: DepartmentSort): Prisma.DepartmentOrderByWithRelationInput[] {
  if (sort === "code") return [{ code: "asc" }, { name: "asc" }, { id: "asc" }];
  if (sort === "status") return [{ status: "asc" }, { name: "asc" }, { id: "asc" }];
  if (sort === "updated") return [{ updatedAt: "desc" }, { id: "desc" }];
  return [{ name: "asc" }, { id: "asc" }];
}

export async function listDepartmentHeads(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.user.findMany({
    where: { role: { in: ["FACULTY", "ADMIN"] }, status: "ACTIVE" },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
}

export async function listDepartmentsPaginated(
  actor: Actor,
  options: {
    query?: string;
    status?: DepartmentListStatus;
    sort?: DepartmentSort;
    page?: number;
    pageSize?: DepartmentPageSize;
  } = {},
) {
  requireRole(actor, "ADMIN");
  const pageSize = departmentPageSizes.includes(options.pageSize ?? 10)
    ? (options.pageSize ?? 10)
    : 10;
  const query = options.query?.trim() ?? "";
  const where: Prisma.DepartmentWhereInput = {
    ...(options.status ? { status: options.status } : {}),
    ...(query
      ? {
          OR: [
            { name: { contains: query } },
            { code: { contains: query } },
            { description: { contains: query } },
          ],
        }
      : {}),
  };
  const total = await prisma.department.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, options.page ?? 1), pageCount);
  const items = await prisma.department.findMany({
    where,
    include: {
      head: { select: { id: true, name: true, email: true } },
      _count: { select: { facultyProfiles: true } },
    },
    orderBy: orderBy(options.sort ?? "name"),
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

async function validateHeadUser(headUserId: string | undefined) {
  if (!headUserId) return null;
  const user = await prisma.user.findUnique({
    where: { id: headUserId },
    select: { id: true, role: true, status: true },
  });
  if (!user || user.status !== "ACTIVE" || !["FACULTY", "ADMIN"].includes(user.role)) {
    throw new Error("The department head must be an active faculty or administrator.");
  }
  return user.id;
}

function conflictError(error: unknown) {
  if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
    return new Error("A department with this name or code already exists.");
  }
  return error;
}

export async function createDepartmentWithDetails(actor: Actor, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = departmentInputSchema.parse(raw);
  const name = input.name.replace(/\s+/g, " ");
  const code = input.code ? normalizeDepartmentCode(input.code) : null;
  const headUserId = await validateHeadUser(input.headUserId);
  try {
    return await prisma.$transaction(async (tx) => {
      const department = await tx.department.create({
        data: {
          name,
          normalizedName: normalizeName(name),
          code,
          description: input.description || null,
          headUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "department.created",
          entityType: "Department",
          entityId: department.id,
          contextJson: { code: department.code, headUserId },
        },
      });
      return department;
    });
  } catch (error) {
    throw conflictError(error);
  }
}

export async function updateDepartmentDetails(actor: Actor, departmentId: string, raw: unknown) {
  requireRole(actor, "ADMIN");
  const input = departmentInputSchema.parse(raw);
  const name = input.name.replace(/\s+/g, " ");
  const code = input.code ? normalizeDepartmentCode(input.code) : null;
  const headUserId = await validateHeadUser(input.headUserId);
  try {
    return await prisma.$transaction(async (tx) => {
      const department = await tx.department.update({
        where: { id: departmentId },
        data: {
          name,
          normalizedName: normalizeName(name),
          code,
          description: input.description || null,
          headUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "department.updated",
          entityType: "Department",
          entityId: departmentId,
          contextJson: { code: department.code, headUserId },
        },
      });
      return department;
    });
  } catch (error) {
    throw conflictError(error);
  }
}

export async function setDepartmentStatusManaged(
  actor: Actor,
  departmentId: string,
  status: DepartmentListStatus,
) {
  requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const department = await tx.department.update({
      where: { id: departmentId },
      data: { status },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: status === "ACTIVE" ? "department.reopened" : "department.archived",
        entityType: "Department",
        entityId: departmentId,
      },
    });
    return department;
  });
}

export async function getDepartmentDependencies(actor: Actor, departmentId: string) {
  requireRole(actor, "ADMIN");
  const [faculty, roleAssignments, permissionGrants, department] = await Promise.all([
    prisma.facultyProfile.count({ where: { departmentId } }),
    prisma.facultyRoleAssignment.count({ where: { departmentId } }),
    prisma.facultyPermissionGrant.count({ where: { departmentId } }),
    prisma.department.findUniqueOrThrow({
      where: { id: departmentId },
      include: {
        head: { select: { id: true, name: true } },
        facultyProfiles: {
          take: 10,
          select: { user: { select: { id: true, name: true, email: true } } },
        },
      },
    }),
  ]);
  return {
    faculty,
    roleAssignments,
    permissionGrants,
    head: department.head,
    facultySample: department.facultyProfiles,
  };
}

export async function deleteDepartment(actor: Actor, departmentId: string) {
  requireRole(actor, "ADMIN");
  const [dependencies, roleAssignments, permissionGrants] = await Promise.all([
    prisma.facultyProfile.count({ where: { departmentId } }),
    prisma.facultyRoleAssignment.count({ where: { departmentId } }),
    prisma.facultyPermissionGrant.count({ where: { departmentId } }),
  ]);
  if (dependencies > 0 || roleAssignments > 0 || permissionGrants > 0) {
    throw new Error(
      `This department cannot be deleted because it is referenced by ${dependencies} faculty account${dependencies === 1 ? "" : "s"}, ${roleAssignments} role assignment${roleAssignments === 1 ? "" : "s"} and ${permissionGrants} individual permission grant${permissionGrants === 1 ? "" : "s"}. Reassign them or archive the department instead.`,
    );
  }
  return prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "department.deleted",
        entityType: "Department",
        entityId: departmentId,
      },
    });
    return tx.department.delete({ where: { id: departmentId } });
  });
}
