import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";

import {
  AuthorizationError,
  requireClassOwner,
  requireInternalActor,
  requireStaff,
} from "@/modules/identity/policies/authorization";
import {
  hasInstitutionPermission,
  hasPermission,
  requireInstitutionPermission,
} from "@/modules/access/services/faculty-permission-service";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export const coursePageSizes = [5, 10, 25, 50] as const;
export type CoursePageSize = (typeof coursePageSizes)[number];
export type CourseSort = "code" | "title" | "status" | "updated";

export function normalizeCourseCode(code: string) {
  return code.trim().replace(/\s+/g, " ").toUpperCase();
}

function normalizePrograms(raw: string | undefined) {
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function programsText(programs: string[]) {
  return programs.length ? programs.map((value) => value.toLowerCase()).join(" | ") : null;
}

const courseInputSchema = z.object({
  code: z.string().trim().min(2).max(100),
  title: z.string().trim().min(2).max(191),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  programs: z.string().trim().max(1000).optional().or(z.literal("")),
});

const courseStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);

function courseOrderBy(sort: CourseSort): Prisma.CourseOrderByWithRelationInput[] {
  if (sort === "title") return [{ title: "asc" }, { code: "asc" }, { id: "asc" }];
  if (sort === "status") return [{ status: "asc" }, { code: "asc" }, { id: "asc" }];
  if (sort === "updated") return [{ updatedAt: "desc" }, { id: "desc" }];
  return [{ code: "asc" }, { id: "asc" }];
}

export async function listCourses(
  actor: Actor,
  options: {
    query?: string;
    status?: "ACTIVE" | "ARCHIVED";
    program?: string;
    sort?: CourseSort;
    page?: number;
    pageSize?: CoursePageSize;
  } = {},
) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.view");
  const pageSize = coursePageSizes.includes(options.pageSize ?? 10) ? (options.pageSize ?? 10) : 10;
  const sort = options.sort ?? "code";
  const query = options.query?.trim() ?? "";
  const where: Prisma.CourseWhereInput = {
    ...(options.status ? { status: options.status } : {}),
    ...(query
      ? {
          OR: [
            { code: { contains: query } },
            { title: { contains: query } },
            { description: { contains: query } },
          ],
        }
      : {}),
    ...(options.program
      ? { programsText: { contains: options.program.trim().toLowerCase() } }
      : {}),
  };
  const total = await prisma.course.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, options.page ?? 1), pageCount);
  const items = await prisma.course.findMany({
    where,
    include: {
      classes: {
        where: { deletedAt: null },
        select: {
          id: true,
          classCode: true,
          courseCode: true,
          title: true,
          section: true,
          status: true,
        },
        orderBy: [{ classCode: "asc" }, { section: "asc" }],
      },
      _count: {
        select: { classes: { where: { deletedAt: null } }, badgeDefinitions: true },
      },
    },
    orderBy: courseOrderBy(sort),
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

export async function listCourseOptions(actor: Actor, includeArchived = false) {
  const authenticated = requireStaff(actor);
  return prisma.course.findMany({
    where: authenticated.role === "ADMIN" && includeArchived ? {} : { status: "ACTIVE" },
    select: { id: true, code: true, title: true, status: true },
    orderBy: [{ status: "asc" }, { code: "asc" }],
  });
}

export type EligibleCourseOption = {
  id: string;
  code: string;
  title: string;
  status: "ACTIVE" | "ARCHIVED";
};

/**
 * Courses a staff member may use in the badge proposal workflow.
 *
 * Administrators see the full active catalog. Faculty only see courses linked to
 * classes they still own (active or archived, never soft-deleted), so courses
 * outside their authorized teaching scope are never disclosed. A course remains
 * eligible while at least one owned, non-deleted class references it.
 */
export async function listEligibleCourseOptions(
  actor: Actor,
  options: { includeCourseId?: string } = {},
): Promise<EligibleCourseOption[]> {
  const staff = requireInternalActor(actor);
  const select = { id: true, code: true, title: true, status: true } as const;
  const includeCourseId = options.includeCourseId?.trim() || null;

  if (staff.role === "ADMIN") {
    return prisma.course.findMany({
      where: includeCourseId
        ? { OR: [{ status: "ACTIVE" }, { id: includeCourseId }] }
        : { status: "ACTIVE" },
      select,
      orderBy: [{ code: "asc" }, { id: "asc" }],
    });
  }
  if (staff.role === "STAFF") {
    const canUseLibrary =
      (await hasInstitutionPermission(staff, "badge.library.view")) ||
      (await hasPermission(staff, "badge.proposal.review")) ||
      (await hasInstitutionPermission(staff, "catalog.view"));
    if (!canUseLibrary) return [];
    return prisma.course.findMany({
      where: includeCourseId
        ? { OR: [{ status: "ACTIVE" }, { id: includeCourseId }] }
        : { status: "ACTIVE" },
      select,
      orderBy: [{ code: "asc" }, { id: "asc" }],
    });
  }
  if (staff.role !== "FACULTY") return [];

  const ownedClasses = await prisma.class.findMany({
    where: {
      ownerUserId: staff.id,
      deletedAt: null,
      courseId: { not: null },
    },
    select: { courseId: true },
  });
  const courseIds = new Set(
    ownedClasses.map((item) => item.courseId).filter((value): value is string => Boolean(value)),
  );
  if (includeCourseId) courseIds.add(includeCourseId);
  if (!courseIds.size) return [];

  return prisma.course.findMany({
    where: {
      id: { in: [...courseIds] },
      ...(includeCourseId
        ? { OR: [{ status: "ACTIVE" }, { id: includeCourseId }] }
        : { status: "ACTIVE" }),
    },
    select,
    orderBy: [{ code: "asc" }, { id: "asc" }],
  });
}

export async function isCourseEligibleForActor(actor: Actor, courseId: string) {
  const staff = requireStaff(actor);
  if (staff.role === "ADMIN") return true;
  if (staff.role !== "FACULTY") return false;
  const count = await prisma.class.count({
    where: {
      ownerUserId: staff.id,
      deletedAt: null,
      courseId,
    },
  });
  return count > 0;
}

export async function getCourse(actor: Actor, courseId: string) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.view");
  return prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    include: {
      classes: {
        where: { deletedAt: null },
        select: {
          id: true,
          classCode: true,
          courseCode: true,
          title: true,
          section: true,
          status: true,
        },
        orderBy: [{ classCode: "asc" }, { section: "asc" }],
      },
      _count: {
        select: { classes: { where: { deletedAt: null } }, badgeDefinitions: true },
      },
    },
  });
}

export async function listClassOptions(actor: Actor) {
  const staff = requireStaff(actor);
  return prisma.class.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
      ...(staff.role === "ADMIN" ? {} : { ownerUserId: staff.id }),
    },
    select: {
      id: true,
      courseId: true,
      classCode: true,
      courseCode: true,
      title: true,
      section: true,
      academicYear: true,
      status: true,
    },
    orderBy: [{ classCode: "asc" }, { courseCode: "asc" }, { section: "asc" }],
    take: 500,
  });
}

function normalizeUniqueConflict(error: unknown) {
  if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
    return new Error("A course with this code already exists.");
  }
  return error;
}

export async function createCourse(actor: Actor, raw: unknown) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.create");
  const input = courseInputSchema.parse(raw);
  const programs = normalizePrograms(input.programs);
  try {
    return await prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          code: input.code.replace(/\s+/g, " "),
          normalizedCode: normalizeCourseCode(input.code),
          title: input.title,
          description: input.description || null,
          programsJson: programs.length ? programs : Prisma.JsonNull,
          programsText: programsText(programs),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "course.created",
          entityType: "Course",
          entityId: course.id,
          contextJson: { code: course.code },
        },
      });
      return course;
    });
  } catch (error) {
    throw normalizeUniqueConflict(error);
  }
}

export async function updateCourse(actor: Actor, courseId: string, raw: unknown) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.edit");
  const input = courseInputSchema.parse(raw);
  const programs = normalizePrograms(input.programs);
  try {
    return await prisma.$transaction(async (tx) => {
      const course = await tx.course.update({
        where: { id: courseId },
        data: {
          code: input.code.replace(/\s+/g, " "),
          normalizedCode: normalizeCourseCode(input.code),
          title: input.title,
          description: input.description || null,
          programsJson: programs.length ? programs : Prisma.JsonNull,
          programsText: programsText(programs),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "course.updated",
          entityType: "Course",
          entityId: courseId,
          contextJson: { code: course.code },
        },
      });
      return course;
    });
  } catch (error) {
    throw normalizeUniqueConflict(error);
  }
}

export async function setCourseStatus(actor: Actor, courseId: string, rawStatus: unknown) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.archive");
  const status = courseStatusSchema.parse(rawStatus);
  return prisma.$transaction(async (tx) => {
    const course = await tx.course.update({ where: { id: courseId }, data: { status } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: status === "ACTIVE" ? "course.reopened" : "course.archived",
        entityType: "Course",
        entityId: courseId,
      },
    });
    return course;
  });
}

/**
 * Deletes a course only when nothing references it. Courses referenced by
 * classes, badge definitions or required-badge mappings are preserved.
 */
export async function deleteCourse(actor: Actor, courseId: string) {
  requireInternalActor(actor);
  await requireInstitutionPermission(actor, "catalog.delete");
  return prisma.$transaction(async (tx) => {
    const course = await tx.course.findUniqueOrThrow({ where: { id: courseId } });
    const [classes, badges, mappings] = await Promise.all([
      tx.class.count({ where: { courseId } }),
      tx.badgeDefinition.count({ where: { courseId } }),
      tx.requiredBadgeMapping.count({ where: { courseId } }),
    ]);
    if (classes || badges || mappings) {
      throw new Error(
        "This course is referenced by classes, badge definitions or monitoring mappings. Archive it instead of deleting it.",
      );
    }
    await tx.course.delete({ where: { id: courseId } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "course.deleted",
        entityType: "Course",
        entityId: courseId,
        contextJson: { code: course.code },
      },
    });
    return course;
  });
}

export async function mapClassToCourse(actor: Actor, classId: string, courseId: string | null) {
  const staff = requireStaff(actor);
  const classRecord = await prisma.class.findUniqueOrThrow({
    where: { id: classId },
    select: { id: true, ownerUserId: true, courseId: true, deletedAt: true },
  });
  if (staff.role === "FACULTY") {
    requireClassOwner(staff, classRecord.ownerUserId);
    if (classRecord.courseId && classRecord.courseId !== (courseId ?? "")) {
      throw new AuthorizationError(
        "Only an administrator can change a mapped class's course association.",
      );
    }
  }
  if (classRecord.deletedAt) throw new Error("Deleted classes cannot be mapped.");

  const nextCourseId = courseId?.trim() || null;
  const changing = classRecord.courseId !== nextCourseId;
  if (staff.role === "ADMIN" && classRecord.courseId && changing) {
    const [activeAssignments, issuances] = await Promise.all([
      prisma.classBadgeAssignment.count({ where: { classId, status: "ACTIVE" } }),
      prisma.badgeIssuance.count({ where: { classId } }),
    ]);
    if (activeAssignments > 0 || issuances > 0) {
      throw new Error(
        "This class has badge assignments or issuance history. Archive it instead of changing its course association.",
      );
    }
  }

  if (!nextCourseId) {
    if (!classRecord.courseId) {
      return prisma.class.findUniqueOrThrow({ where: { id: classId } });
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.class.update({
        where: { id: classId },
        data: { courseId: null },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "class.course_unmapped",
          entityType: "Class",
          entityId: classId,
          contextJson: {
            previousCourseId: classRecord.courseId,
            source: "class_settings",
          },
        },
      });
      return updated;
    });
  }

  const course = await prisma.course.findUniqueOrThrow({ where: { id: nextCourseId } });
  if (course.status !== "ACTIVE" && course.id !== classRecord.courseId) {
    throw new Error("Archived courses cannot be newly assigned.");
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.class.update({
      where: { id: classId },
      data: { courseId: course.id, courseCode: course.code, title: course.title },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "class.course_mapped",
        entityType: "Class",
        entityId: classId,
        contextJson: {
          courseId: course.id,
          code: course.code,
          previousCourseId: classRecord.courseId,
          source: "class_settings",
        },
      },
    });
    return updated;
  });
}
