import "server-only";

import { Prisma } from "@prisma/client";
import {
  getPermissionScopes,
  type PermissionScope,
} from "@/modules/access/services/faculty-permission-service";
import { requireInternalActor } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  facultyPageSizes,
  type FacultyListSort,
  type FacultyListStatus,
  type FacultyPageSize,
} from "./faculty-service";

const supportPermissionKeys = [
  "faculty.password.reset",
  "faculty.suspend",
  "faculty.reactivate",
  "faculty.suspension.view",
  "faculty.manage",
] as const;

type SupportPermissionKey = (typeof supportPermissionKeys)[number];

export type FacultySupportAccess = {
  admin: boolean;
  canAccess: boolean;
  scopes: Record<SupportPermissionKey, PermissionScope>;
  authorizedTargets: Map<
    string,
    Set<"faculty.suspend" | "faculty.reactivate" | "faculty.suspension.view">
  >;
};

export type FacultySupportActionFlags = {
  canResetPassword: boolean;
  canResendActivation: boolean;
  canSuspend: boolean;
  canReactivate: boolean;
  canViewHistory: boolean;
};

export type FacultySupportRow = {
  id: string;
  name: string;
  email: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  employeeId: string | null;
  title: string | null;
  departmentId: string | null;
  departmentName: string | null;
  rolesVisible: boolean;
  roles: string[];
  firstLoginAt: Date | null;
  lastLoginAt: Date | null;
  loginStatus: "CONFIRMED_NEVER" | "PREVIOUSLY_LOGGED_IN" | "UNKNOWN";
  createdAt: Date;
  activationExpiresAt: Date | null;
  resetDeliveryStatus: "PENDING" | "PROCESSING" | "RETRY_SCHEDULED" | "SENT" | "FAILED" | null;
  actions: FacultySupportActionFlags;
};

export type FacultySupportResult = {
  items: FacultySupportRow[];
  page: number;
  pageSize: FacultyPageSize;
  pageCount: number;
  total: number;
  hasNext: boolean;
  hasPrevious: boolean;
};

async function loadFacultySupportAccess(actor: Actor): Promise<FacultySupportAccess> {
  const staff = requireInternalActor(actor);
  const scopes = (await getPermissionScopes(staff, [...supportPermissionKeys])) as Record<
    SupportPermissionKey,
    PermissionScope
  >;
  const admin = staff.role === "ADMIN";
  const authorizedTargets = new Map<
    string,
    Set<"faculty.suspend" | "faculty.reactivate" | "faculty.suspension.view">
  >();
  if (!admin) {
    const authorizations = await prisma.facultyAccountAuthorization.findMany({
      where: {
        actorUserId: staff.id,
        permission: { in: ["faculty.suspend", "faculty.reactivate", "faculty.suspension.view"] },
      },
      select: { targetUserId: true, permission: true },
    });
    for (const authorization of authorizations) {
      if (authorization.permission === "faculty.suspend" && !scopes["faculty.suspend"].any) {
        continue;
      }
      if (authorization.permission === "faculty.reactivate" && !scopes["faculty.reactivate"].any) {
        continue;
      }
      if (
        authorization.permission === "faculty.suspension.view" &&
        !scopes["faculty.suspension.view"].any
      ) {
        continue;
      }
      const permissions =
        authorizedTargets.get(authorization.targetUserId) ??
        new Set<"faculty.suspend" | "faculty.reactivate" | "faculty.suspension.view">();
      permissions.add(
        authorization.permission as
          "faculty.suspend" | "faculty.reactivate" | "faculty.suspension.view",
      );
      authorizedTargets.set(authorization.targetUserId, permissions);
    }
  }
  const canAccess =
    admin ||
    scopes["faculty.password.reset"].any ||
    scopes["faculty.suspend"].any ||
    scopes["faculty.reactivate"].any ||
    scopes["faculty.suspension.view"].any;
  return { admin, canAccess, scopes, authorizedTargets };
}

export async function getFacultySupportAccess(actor: Actor) {
  return loadFacultySupportAccess(actor);
}

function scopeMatchesResource(
  scope: PermissionScope,
  resource: { departmentId: string | null; courseIds: string[]; classIds: string[] },
) {
  if (scope.school) return true;
  if (resource.departmentId && scope.departmentIds.includes(resource.departmentId)) return true;
  if (resource.courseIds.some((courseId) => scope.courseIds.includes(courseId))) return true;
  if (resource.classIds.some((classId) => scope.classIds.includes(classId))) return true;
  return false;
}

function resetScopeMatchesResource(
  scope: PermissionScope,
  resource: { departmentId: string | null; courseIds: string[] },
) {
  if (scope.school) return true;
  if (resource.departmentId && scope.departmentIds.includes(resource.departmentId)) return true;
  return resource.courseIds.some((courseId) => scope.courseIds.includes(courseId));
}

function supportOrderBy(sort: FacultyListSort): Prisma.UserOrderByWithRelationInput[] {
  if (sort === "employeeId") {
    return [{ facultyProfile: { employeeId: "asc" } }, { name: "asc" }, { id: "asc" }];
  }
  if (sort === "status") {
    return [{ status: "asc" }, { name: "asc" }, { id: "asc" }];
  }
  return [{ name: "asc" }, { id: "asc" }];
}

export async function listFacultySupportRecords(
  actor: Actor,
  filters: {
    query?: string;
    status?: FacultyListStatus;
    sort?: FacultyListSort;
    page?: number;
    pageSize?: FacultyPageSize;
  } = {},
): Promise<FacultySupportResult> {
  const staff = requireInternalActor(actor);
  const access = await getFacultySupportAccess(staff);
  const pageSize = facultyPageSizes.includes(filters.pageSize ?? 10)
    ? (filters.pageSize ?? 10)
    : 10;
  const page = Math.max(1, filters.page ?? 1);
  const query = filters.query?.trim() ?? "";
  const sort = filters.sort ?? "name";
  const resetScope = access.scopes["faculty.password.reset"];
  const and: Prisma.UserWhereInput[] = [];
  if (query) {
    and.push({
      OR: [
        { name: { contains: query } },
        { email: { contains: query } },
        { facultyProfile: { employeeId: { contains: query } } },
        { facultyProfile: { department: { name: { contains: query } } } },
      ],
    });
  }
  if (!access.admin) {
    and.push({ id: { not: staff.id } });
    if (!resetScope.school) {
      const visibleScopes: Prisma.UserWhereInput[] = [];
      if (resetScope.departmentIds.length) {
        visibleScopes.push({
          facultyProfile: { departmentId: { in: resetScope.departmentIds } },
        });
      }
      if (resetScope.courseIds.length) {
        visibleScopes.push({
          ownedClasses: { some: { courseId: { in: resetScope.courseIds } } },
        });
      }
      if (resetScope.classIds.length) {
        visibleScopes.push({ ownedClasses: { some: { id: { in: resetScope.classIds } } } });
      }
      if (access.authorizedTargets.size) {
        visibleScopes.push({ id: { in: [...access.authorizedTargets.keys()] } });
      }
      if (!visibleScopes.length) {
        return {
          items: [],
          page: 1,
          pageSize,
          pageCount: 1,
          total: 0,
          hasNext: false,
          hasPrevious: false,
        };
      }
      and.push({ OR: visibleScopes });
    }
  }
  const where: Prisma.UserWhereInput = {
    role: "FACULTY",
    status: filters.status ?? { in: ["ACTIVE", "INACTIVE", "SUSPENDED"] },
    ...(and.length ? { AND: and } : {}),
  };
  const total = await prisma.user.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount);
  const rows = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      firstLoginAt: true,
      lastLoginAt: true,
      loginStatus: true,
      createdAt: true,
      facultyProfile: {
        select: {
          employeeId: true,
          title: true,
          departmentId: true,
          department: { select: { name: true } },
        },
      },
      facultyRoleAssignments: { select: { role: { select: { name: true } } } },
      facultyNotifications: {
        where: { type: "PASSWORD_RESET" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true },
      },
      ownedClasses: { select: { id: true, courseId: true } },
      facultyActivationTokens: {
        where: { usedAt: null, expiresAt: { gt: new Date() } },
        select: { expiresAt: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: supportOrderBy(sort),
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
  });
  const manageScope = access.scopes["faculty.manage"];
  return {
    items: rows.map((row) => {
      const departmentId = row.facultyProfile?.departmentId ?? null;
      const courseIds = [
        ...new Set(
          row.ownedClasses
            .map((classRecord) => classRecord.courseId)
            .filter((value): value is string => Boolean(value)),
        ),
      ];
      const classIds = row.ownedClasses.map((classRecord) => classRecord.id);
      const authorized = access.authorizedTargets.get(row.id);
      const canSuspend = access.admin || Boolean(authorized?.has("faculty.suspend"));
      const canReactivate = access.admin || Boolean(authorized?.has("faculty.reactivate"));
      const canViewHistory = access.admin || Boolean(authorized?.has("faculty.suspension.view"));
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        status: row.status as "ACTIVE" | "INACTIVE" | "SUSPENDED",
        employeeId: row.facultyProfile?.employeeId ?? null,
        title: row.facultyProfile?.title ?? null,
        departmentId,
        departmentName: row.facultyProfile?.department?.name ?? null,
        rolesVisible:
          access.admin || scopeMatchesResource(manageScope, { departmentId, courseIds, classIds }),
        roles: row.facultyRoleAssignments.map((assignment) => assignment.role.name),
        firstLoginAt: row.firstLoginAt,
        lastLoginAt: row.lastLoginAt,
        loginStatus: row.loginStatus,
        createdAt: row.createdAt,
        activationExpiresAt: row.facultyActivationTokens[0]?.expiresAt ?? null,
        resetDeliveryStatus: row.facultyNotifications[0]?.status ?? null,
        actions: {
          canResetPassword:
            access.admin || resetScopeMatchesResource(resetScope, { departmentId, courseIds }),
          canResendActivation: canSuspend && row.status === "ACTIVE",
          canSuspend,
          canReactivate,
          canViewHistory,
        },
      };
    }),
    page: currentPage,
    pageSize,
    pageCount,
    total,
    hasNext: currentPage < pageCount,
    hasPrevious: currentPage > 1,
  };
}
