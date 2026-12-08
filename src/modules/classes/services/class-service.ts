import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  requireClassOwner,
  requireRole,
  requireStaff,
} from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import {
  assertAcademicPeriodInputShape,
  resolveClassAcademicPeriod,
} from "@/modules/academic-catalog/services/academic-period-service";
import {
  CLASS_DELETION_BLOCKED_MESSAGE,
  CLASS_DELETION_IN_PROGRESS_MESSAGE,
} from "@/modules/classes/constants";
import { prisma } from "@/platform/db/prisma";

const classSchema = z.object({
  classCode: z.string().trim().min(1).max(100),
  courseId: z.string().trim().max(191).optional(),
  courseCode: z.string().trim().max(100).optional().or(z.literal("")),
  title: z.string().trim().max(191).optional().or(z.literal("")),
  section: z.string().trim().min(1).max(100),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  academicPeriodMode: z.enum(["period", "preserve"]).optional(),
  academicYearId: z.string().trim().optional(),
  academicCalendarId: z.string().trim().optional(),
  academicTermId: z.string().trim().optional(),
  academicYear: z.string().trim().optional(),
  term: z.string().trim().optional(),
});

export const classPageSizes = [5, 10, 25, 50] as const;
export type ClassPageSize = (typeof classPageSizes)[number];
export type ClassSort = "updated" | "courseCode" | "title" | "status";
export type ArchivedClassSort = "updated" | "courseCode" | "title" | "term" | "issuance";

export { CLASS_DELETION_BLOCKED_MESSAGE };

export class ClassDeletionBlockedError extends Error {
  constructor(message = CLASS_DELETION_BLOCKED_MESSAGE) {
    super(message);
    this.name = "ClassDeletionBlockedError";
  }
}

function classOrderBy(sort: ClassSort): Prisma.ClassOrderByWithRelationInput[] {
  if (sort === "courseCode") {
    return [{ courseCode: "asc" }, { title: "asc" }, { id: "asc" }];
  }
  if (sort === "title") return [{ title: "asc" }, { courseCode: "asc" }, { id: "asc" }];
  if (sort === "status") {
    return [{ status: "asc" }, { courseCode: "asc" }, { id: "asc" }];
  }
  return [{ updatedAt: "desc" }, { id: "desc" }];
}

function archivedOrderBy(sort: ArchivedClassSort): Prisma.ClassOrderByWithRelationInput[] {
  if (sort === "courseCode") {
    return [{ courseCode: "asc" }, { title: "asc" }, { id: "asc" }];
  }
  if (sort === "title") return [{ title: "asc" }, { courseCode: "asc" }, { id: "asc" }];
  if (sort === "term") {
    return [{ academicYear: "desc" }, { term: "asc" }, { courseCode: "asc" }, { id: "asc" }];
  }
  if (sort === "issuance") {
    return [{ badgeIssuances: { _count: "desc" } }, { updatedAt: "desc" }, { id: "desc" }];
  }
  return [{ updatedAt: "desc" }, { id: "desc" }];
}

function classScope(actor: Actor): Prisma.ClassWhereInput {
  return actor.role === "FACULTY" ? { ownerUserId: actor.id } : {};
}

export async function listClasses(
  actor: Actor,
  query = "",
  page = 1,
  options: { pageSize?: ClassPageSize; sort?: ClassSort } = {},
) {
  requireStaff(actor);
  const pageSize = classPageSizes.includes(options.pageSize ?? 5) ? (options.pageSize ?? 5) : 5;
  const where: Prisma.ClassWhereInput = {
    deletedAt: null,
    status: "ACTIVE",
    ...classScope(actor),
    ...(query
      ? {
          OR: [
            { classCode: { contains: query } },
            { courseCode: { contains: query } },
            { title: { contains: query } },
            { section: { contains: query } },
          ],
        }
      : {}),
  };
  const total = await prisma.class.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const rows = await prisma.class.findMany({
    where,
    include: {
      owner: { select: { name: true, email: true } },
      academicPeriod: {
        include: {
          academicYear: { select: { id: true, label: true } },
          term: { include: { calendar: { select: { id: true, code: true, name: true } } } },
        },
      },
      _count: { select: { badgeIssuances: true } },
    },
    orderBy: classOrderBy(options.sort ?? "updated"),
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
  });
  return {
    items: rows,
    page: currentPage,
    pageSize,
    pageCount,
    total,
    hasNext: currentPage < pageCount,
    hasPrevious: currentPage > 1,
  };
}

export async function listArchivedClasses(
  actor: Actor,
  filters: { query?: string; academicYear?: string; term?: string } = {},
  page = 1,
  options: { pageSize?: ClassPageSize; sort?: ArchivedClassSort } = {},
) {
  requireStaff(actor);
  const pageSize = classPageSizes.includes(options.pageSize ?? 5) ? (options.pageSize ?? 5) : 5;
  const query = filters.query?.trim() ?? "";
  const academicYear = filters.academicYear?.trim() ?? "";
  const term = filters.term?.trim() ?? "";
  const where: Prisma.ClassWhereInput = {
    deletedAt: null,
    status: "ARCHIVED",
    ...classScope(actor),
    ...(academicYear ? { academicYear } : {}),
    ...(term ? { term } : {}),
    ...(query
      ? {
          OR: [
            { classCode: { contains: query } },
            { courseCode: { contains: query } },
            { title: { contains: query } },
            { section: { contains: query } },
          ],
        }
      : {}),
  };
  const total = await prisma.class.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const rows = await prisma.class.findMany({
    where,
    include: {
      owner: { select: { name: true, email: true } },
      academicPeriod: {
        include: {
          academicYear: { select: { id: true, label: true } },
          term: { include: { calendar: { select: { id: true, code: true, name: true } } } },
        },
      },
      _count: { select: { badgeIssuances: true } },
    },
    orderBy: archivedOrderBy(options.sort ?? "updated"),
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
  });
  return {
    items: rows,
    page: currentPage,
    pageSize,
    pageCount,
    total,
    hasNext: currentPage < pageCount,
    hasPrevious: currentPage > 1,
  };
}

function normalizeClassCodeConflict(error: unknown) {
  if (error && typeof error === "object" && (error as { code?: unknown }).code === "P2002") {
    return new Error(
      "A class with this class code already exists for the selected academic period.",
    );
  }
  return error;
}

export async function createClass(actor: Actor, raw: unknown) {
  requireRole(actor, "FACULTY");
  const input = classSchema.parse(raw);
  assertAcademicPeriodInputShape(input, { forCreate: true });
  const requestedCourseId = input.courseId?.trim() ?? "";
  if (!requestedCourseId) {
    throw new Error(
      "Select an authorized course from the centralized catalog before creating a class.",
    );
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const period = await resolveClassAcademicPeriod(tx, input, { forCreate: true });
      if (!period) throw new Error("Select an academic period for the new class.");
      const course = await tx.course.findUnique({
        where: { id: requestedCourseId },
        select: { id: true, code: true, title: true, status: true },
      });
      if (!course) throw new Error("Select a course that exists in the centralized catalog.");
      if (course.status !== "ACTIVE") {
        throw new Error("Archived courses cannot be assigned to a new class.");
      }
      const courseId = course.id;
      const courseCode = course.code;
      const item = await tx.class.create({
        data: {
          classCode: input.classCode,
          courseId,
          courseCode,
          title: course.title,
          section: input.section,
          description: input.description || null,
          ownerUserId: actor.id,
          academicPeriodId: period.academicPeriodId,
          academicYear: period.academicYear,
          term: period.term,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "class.created",
          entityType: "Class",
          entityId: item.id,
          contextJson: {
            classCode: item.classCode,
            academicPeriodId: period.academicPeriodId,
            courseId,
          },
        },
      });
      return item;
    });
  } catch (error) {
    throw normalizeClassCodeConflict(error);
  }
}

export async function editClass(actor: Actor, classId: string, raw: unknown) {
  const input = classSchema.parse(raw);
  assertAcademicPeriodInputShape(input, { forCreate: false });
  const existing = await prisma.class.findUniqueOrThrow({
    where: { id: classId },
    select: {
      ownerUserId: true,
      deletedAt: true,
      academicPeriodId: true,
      courseId: true,
      classCode: true,
      courseCode: true,
      title: true,
    },
  });
  requireClassOwner(actor, existing.ownerUserId);
  if (existing.deletedAt) throw new Error("Deleted classes cannot be edited.");
  const courseIdProvided = input.courseId !== undefined;
  const requestedCourseId = input.courseId?.trim() ?? "";
  const legacyCourseCode = input.courseCode?.trim() ?? "";
  try {
    return await prisma.$transaction(async (tx) => {
      const period = await resolveClassAcademicPeriod(tx, input, {
        existingPeriodId: existing.academicPeriodId,
        forCreate: false,
      });
      let courseData: { courseId: string | null; courseCode: string; title?: string } | null = null;
      let courseChanged = false;
      if (existing.courseId) {
        if (courseIdProvided && requestedCourseId !== existing.courseId) {
          throw new Error(
            "A mapped class must keep its centralized course association. Contact an administrator for controlled correction.",
          );
        }
        courseData = {
          courseId: existing.courseId,
          courseCode: existing.courseCode,
          title: existing.title,
        };
      } else if (requestedCourseId) {
        const course = await tx.course.findUnique({
          where: { id: requestedCourseId },
          select: { id: true, code: true, title: true, status: true },
        });
        if (!course) throw new Error("Select a course that exists in the centralized catalog.");
        if (course.status !== "ACTIVE") {
          throw new Error("Archived courses cannot be newly assigned to a class.");
        }
        courseData = { courseId: course.id, courseCode: course.code, title: course.title };
        courseChanged = true;
      } else {
        courseData = {
          courseId: null,
          courseCode: legacyCourseCode || existing.courseCode,
          title: existing.title,
        };
      }
      const item = await tx.class.update({
        where: { id: classId },
        data: {
          classCode: input.classCode,
          section: input.section,
          description: input.description || null,
          ...(courseData ?? {}),
          ...(period
            ? {
                academicPeriodId: period.academicPeriodId,
                academicYear: period.academicYear,
                term: period.term,
              }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: courseChanged ? "class.course_mapped" : "class.updated",
          entityType: "Class",
          entityId: classId,
          contextJson: {
            classCode: input.classCode,
            ...(period ? { academicPeriodId: period.academicPeriodId } : {}),
            ...(courseData ? { courseId: courseData.courseId } : {}),
          },
        },
      });
      return item;
    });
  } catch (error) {
    throw normalizeClassCodeConflict(error);
  }
}

export async function setClassStatus(actor: Actor, classId: string, status: "ACTIVE" | "ARCHIVED") {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.class.findUniqueOrThrow({
      where: { id: classId },
      select: { ownerUserId: true, deletedAt: true },
    });
    requireClassOwner(actor, existing.ownerUserId);
    if (existing.deletedAt) {
      throw new Error("Deleted classes cannot be archived or restored.");
    }
    const item = await tx.class.update({ where: { id: classId }, data: { status } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: status === "ACTIVE" ? "class.reopened" : "class.archived",
        entityType: "Class",
        entityId: classId,
      },
    });
    return item;
  });
}

export async function restoreClass(actor: Actor, classId: string) {
  return setClassStatus(actor, classId, "ACTIVE");
}

type LockedClass = {
  id: string;
  ownerUserId: string;
  status: "ACTIVE" | "ARCHIVED";
  deletedAt: Date | null;
};

export async function deleteClass(actor: Actor, classId: string) {
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<LockedClass[]>(Prisma.sql`
      SELECT id, owner_user_id AS ownerUserId, status, deleted_at AS deletedAt
      FROM classes
      WHERE id = ${classId}
      FOR UPDATE
    `);
    if (!locked) throw new Error("Class not found.");
    requireClassOwner(actor, locked.ownerUserId);
    if (locked.deletedAt) throw new Error("This class is already deleted.");

    const now = new Date();
    const [issuanceCount, pendingBatchCount, pendingReservationCount] = await Promise.all([
      tx.badgeIssuance.count({ where: { classId } }),
      tx.issuanceBatch.count({
        where: { classId, status: { in: ["READY", "SIGNING"] } },
      }),
      tx.issuanceTupleReservation.count({
        where: { classId, expiresAt: { gt: now } },
      }),
    ]);

    if (issuanceCount > 0) {
      throw new ClassDeletionBlockedError();
    }
    if (pendingBatchCount > 0 || pendingReservationCount > 0) {
      throw new ClassDeletionBlockedError(CLASS_DELETION_IN_PROGRESS_MESSAGE);
    }

    const item = await tx.class.update({
      where: { id: classId },
      data: { status: "ARCHIVED", deletedAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "class.deleted",
        entityType: "Class",
        entityId: classId,
        contextJson: {
          issuanceCount,
          pendingBatchCount,
          pendingReservationCount,
        },
      },
    });
    return item;
  });
}
