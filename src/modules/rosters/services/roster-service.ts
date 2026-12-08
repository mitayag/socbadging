import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireClassOwner, requireStaff } from "@/modules/identity/policies/authorization";
import {
  queueEnrollmentRemoval,
  queueEnrollmentWelcome,
} from "@/modules/notifications/services/enrollment-notification-service";
import {
  resolveStudentPortalStatus,
  studentPortalStatusMeta,
  studentPortalStatusOrder,
  type StudentPortalStatus,
} from "@/modules/student/services/student-portal-status";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { lockActiveActor } from "@/platform/db/actor-lock";

const studentSchema = z.object({
  studentNumber: z.string().trim().min(1).max(100),
  firstName: z.string().trim().min(1).max(191),
  lastName: z.string().trim().min(1).max(191),
  email: z.email().transform((v) => v.trim().toLowerCase()),
});
type RosterDb = Prisma.TransactionClient;

async function owned(actor: Actor, classId: string, db: RosterDb = prisma) {
  const item = await db.class.findUniqueOrThrow({
    where: { id: classId },
    select: { ownerUserId: true },
  });
  if (actor.role === "ADMIN") return requireStaff(actor);
  return requireClassOwner(actor, item.ownerUserId);
}

export async function getClassWorkspace(actor: Actor, classId: string) {
  requireStaff(actor);
  const item = await prisma.class.findUniqueOrThrow({
    where: { id: classId },
    include: {
      owner: { select: { name: true, email: true } },
      academicPeriod: {
        include: {
          academicYear: { select: { id: true, label: true } },
          term: { include: { calendar: { select: { id: true, code: true, name: true } } } },
        },
      },
    },
  });
  if (actor.role === "FACULTY") requireClassOwner(actor, item.ownerUserId);
  return item;
}
export const rosterPageSizes = [5, 10, 25, 50] as const;
export type RosterPageSize = (typeof rosterPageSizes)[number];
export type RosterSort = "name" | "studentNumber" | "status";

const studentPortalSelect = {
  id: true,
  studentNumber: true,
  firstName: true,
  lastName: true,
  email: true,
  account: {
    select: {
      userId: true,
      activatedAt: true,
      firstLoginAt: true,
      lastLoginAt: true,
      loginStatus: true,
      createdAt: true,
      user: { select: { status: true, email: true } },
    },
  },
  tokens: {
    where: { type: "ACTIVATION" as const },
    select: { expiresAt: true, usedAt: true },
    orderBy: { createdAt: "desc" as const },
    take: 5,
  },
} satisfies Prisma.StudentSelect;

function portalStatusWhere(
  status: StudentPortalStatus | undefined,
  now: Date,
): Prisma.ClassStudentWhereInput {
  if (!status) return {};
  const activeActivation = {
    type: "ACTIVATION" as const,
    usedAt: null,
    expiresAt: { gt: now },
  };
  if (status === "ACTIVE") {
    return {
      student: {
        account: {
          user: { status: "ACTIVE" },
          NOT: {
            loginStatus: "UNKNOWN",
            activatedAt: null,
            firstLoginAt: null,
            lastLoginAt: null,
          },
        },
      },
    };
  }
  if (status === "UNKNOWN_ACTIVATION_HISTORY") {
    return {
      student: {
        account: {
          user: { status: "ACTIVE" },
          loginStatus: "UNKNOWN",
          activatedAt: null,
          firstLoginAt: null,
          lastLoginAt: null,
        },
      },
    };
  }
  if (status === "DISABLED") {
    return {
      student: { account: { user: { status: { in: ["INACTIVE", "SUSPENDED", "DELETED"] } } } },
    };
  }
  if (status === "PENDING_ACTIVATION") {
    return { student: { account: null, tokens: { some: activeActivation } } };
  }
  if (status === "ACTIVATION_EXPIRED") {
    return {
      student: {
        account: null,
        tokens: { none: activeActivation, some: { type: "ACTIVATION", usedAt: null } },
      },
    };
  }
  return {
    student: {
      account: null,
      tokens: { none: { type: "ACTIVATION", usedAt: null } },
    },
  };
}

export type RosterPortalStatusSummary = {
  total: number;
  statuses: Array<{ status: StudentPortalStatus; label: string; tone: string; count: number }>;
};

export async function getRosterPortalStatusSummary(
  actor: Actor,
  classId: string,
): Promise<RosterPortalStatusSummary> {
  await getClassWorkspace(actor, classId);
  const now = new Date();
  const rows = await prisma.classStudent.findMany({
    where: { classId, enrollmentStatus: "ACTIVE" },
    select: { student: { select: studentPortalSelect } },
  });
  const counts = new Map<StudentPortalStatus, number>();
  for (const row of rows) {
    const portal = resolveStudentPortalStatus({
      now,
      account: row.student.account,
      activationTokens: row.student.tokens,
    });
    counts.set(portal.status, (counts.get(portal.status) ?? 0) + 1);
  }
  return {
    total: rows.length,
    statuses: studentPortalStatusOrder.map((status) => {
      const meta = studentPortalStatusMeta(status);
      return {
        status,
        label: meta.label,
        tone: meta.tone,
        count: counts.get(status) ?? 0,
      };
    }),
  };
}

function rosterOrderBy(sort: RosterSort): Prisma.ClassStudentOrderByWithRelationInput[] {
  if (sort === "studentNumber") {
    return [{ student: { studentNumber: "asc" } }, { studentId: "asc" }];
  }
  if (sort === "status") {
    return [
      { enrollmentStatus: "asc" },
      { student: { lastName: "asc" } },
      { student: { firstName: "asc" } },
      { studentId: "asc" },
    ];
  }
  return [
    { student: { lastName: "asc" } },
    { student: { firstName: "asc" } },
    { studentId: "asc" },
  ];
}

export async function listRoster(
  actor: Actor,
  classId: string,
  query = "",
  status?: "ACTIVE" | "REMOVED",
  page = 1,
  options: {
    pageSize?: RosterPageSize;
    sort?: RosterSort;
    portalStatus?: StudentPortalStatus;
  } = {},
) {
  await getClassWorkspace(actor, classId);
  const now = new Date();
  const pageSize = rosterPageSizes.includes(options.pageSize ?? 5) ? (options.pageSize ?? 5) : 5;
  const enrollmentStatus = status ?? "ACTIVE";
  const conditions: Prisma.ClassStudentWhereInput[] = [];
  if (query) {
    conditions.push({
      student: {
        OR: [
          { studentNumber: { contains: query } },
          { firstName: { contains: query } },
          { lastName: { contains: query } },
          { email: { contains: query } },
        ],
      },
    });
  }
  const portalCondition = portalStatusWhere(options.portalStatus, now);
  if (Object.keys(portalCondition).length) conditions.push(portalCondition);
  const where: Prisma.ClassStudentWhereInput = {
    classId,
    enrollmentStatus,
    ...(conditions.length ? { AND: conditions } : {}),
  };
  const total = await prisma.classStudent.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const rows = await prisma.classStudent.findMany({
    where,
    include: { student: { select: studentPortalSelect } },
    orderBy: rosterOrderBy(options.sort ?? "name"),
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
  });
  return {
    items: rows.map((row) => ({
      ...row,
      portal: resolveStudentPortalStatus({
        now,
        account: row.student.account,
        activationTokens: row.student.tokens,
      }),
    })),
    page: currentPage,
    pageSize,
    pageCount,
    total,
    hasNext: currentPage < pageCount,
    hasPrevious: currentPage > 1,
  };
}
export async function addStudent(
  actor: Actor,
  classId: string,
  raw: unknown,
  hooks?: { beforeActorLock?: () => Promise<void> },
) {
  await owned(actor, classId);
  const input = studentSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    if (hooks?.beforeActorLock) await hooks.beforeActorLock();
    await lockActiveActor(tx, actor);
    await owned(actor, classId, tx);
    const existing = await tx.student.findUnique({ where: { studentNumber: input.studentNumber } });
    const existingMembership = existing
      ? await tx.classStudent.findUnique({
          where: { classId_studentId: { classId, studentId: existing.id } },
          select: { enrollmentStatus: true },
        })
      : null;
    if (
      existing &&
      (existing.firstName !== input.firstName ||
        existing.lastName !== input.lastName ||
        existing.email !== input.email)
    )
      throw new Error("Student number already exists with different identity details");
    const student = await tx.student.upsert({
      where: { studentNumber: input.studentNumber },
      create: input,
      update: {},
    });
    const membership = await tx.classStudent.upsert({
      where: { classId_studentId: { classId, studentId: student.id } },
      create: { classId, studentId: student.id },
      update: { enrollmentStatus: "ACTIVE" },
    });
    const reEnrolled = existingMembership?.enrollmentStatus === "REMOVED";
    if (!existingMembership || reEnrolled) {
      await queueEnrollmentWelcome(tx, {
        studentId: student.id,
        classId,
        eventAt: membership.updatedAt,
        actorUserId: actor.id,
      });
    }
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: reEnrolled ? "roster.student_restored" : "roster.student_added",
        entityType: "Student",
        entityId: student.id,
        contextJson: {
          classId,
          ...(reEnrolled ? { via: "add-student", reEnrolled: true } : {}),
        },
      },
    });
    return student;
  });
}
export async function editStudent(actor: Actor, classId: string, studentId: string, raw: unknown) {
  await owned(actor, classId);
  const input = studentSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    await lockActiveActor(tx, actor);
    await owned(actor, classId, tx);
    const membership = await tx.classStudent.findUnique({
      where: { classId_studentId: { classId, studentId } },
    });
    if (!membership) throw new Error("Student is not enrolled in this class");
    const shared = await tx.classStudent.count({
      where: { studentId, class: { ownerUserId: { not: actor.id } } },
    });
    if (shared) throw new Error("Shared student identity must be updated by an administrator");
    const student = await tx.student.update({ where: { id: studentId }, data: input });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "roster.student_updated",
        entityType: "Student",
        entityId: studentId,
        contextJson: { classId },
      },
    });
    return student;
  });
}
export async function setEnrollmentStatus(
  actor: Actor,
  classId: string,
  studentId: string,
  status: "ACTIVE" | "REMOVED",
) {
  await owned(actor, classId);
  return prisma.$transaction(async (tx) => {
    await lockActiveActor(tx, actor);
    await owned(actor, classId, tx);
    const existing = await tx.classStudent.findUniqueOrThrow({
      where: { classId_studentId: { classId, studentId } },
      select: { enrollmentStatus: true },
    });
    const item = await tx.classStudent.update({
      where: { classId_studentId: { classId, studentId } },
      data: { enrollmentStatus: status },
    });
    if (existing.enrollmentStatus !== status) {
      if (status === "REMOVED") {
        await queueEnrollmentRemoval(tx, {
          studentId,
          classId,
          eventAt: item.updatedAt,
          actorUserId: actor.id,
        });
      } else {
        await queueEnrollmentWelcome(tx, {
          studentId,
          classId,
          eventAt: item.updatedAt,
          actorUserId: actor.id,
        });
      }
    }
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: status === "ACTIVE" ? "roster.student_restored" : "roster.student_removed",
        entityType: "Student",
        entityId: studentId,
        contextJson: { classId },
      },
    });
    return item;
  });
}

export type BulkEnrollmentSummary = {
  removed: number;
  restored: number;
  resent: number;
  skipped: number;
  failed: number;
};

const MAX_BULK_STUDENTS = 1000;

export async function resolveRosterStudentIds(
  actor: Actor,
  classId: string,
  input: {
    studentIds?: string[];
    scope?: "selected" | "all";
    query?: string;
    status?: "ACTIVE" | "REMOVED";
    portalStatus?: StudentPortalStatus;
  },
) {
  await getClassWorkspace(actor, classId);
  if (input.scope === "all") {
    const conditions: Prisma.ClassStudentWhereInput[] = [];
    if (input.query) {
      conditions.push({
        student: {
          OR: [
            { studentNumber: { contains: input.query } },
            { firstName: { contains: input.query } },
            { lastName: { contains: input.query } },
            { email: { contains: input.query } },
          ],
        },
      });
    }
    const portalCondition = portalStatusWhere(input.portalStatus, new Date());
    if (Object.keys(portalCondition).length) conditions.push(portalCondition);
    const rows = await prisma.classStudent.findMany({
      where: {
        classId,
        enrollmentStatus: input.status ?? "ACTIVE",
        ...(conditions.length ? { AND: conditions } : {}),
      },
      select: { studentId: true },
    });
    return rows.map((row) => row.studentId).slice(0, MAX_BULK_STUDENTS);
  }
  const ids = [...new Set((input.studentIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) return [];
  if (ids.length > MAX_BULK_STUDENTS) throw new Error("Select fewer students at a time.");
  const rows = await prisma.classStudent.findMany({
    where: { classId, studentId: { in: ids }, enrollmentStatus: "ACTIVE" },
    select: { studentId: true },
  });
  return rows.map((row) => row.studentId);
}

export async function bulkRemoveEnrollments(
  actor: Actor,
  classId: string,
  studentIds: string[],
): Promise<BulkEnrollmentSummary> {
  await getClassWorkspace(actor, classId);
  const summary: BulkEnrollmentSummary = {
    removed: 0,
    restored: 0,
    resent: 0,
    skipped: 0,
    failed: 0,
  };
  for (const studentId of [...new Set(studentIds)].slice(0, MAX_BULK_STUDENTS)) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        await lockActiveActor(tx, actor);
        const [membership] = await tx.$queryRaw<Array<{ enrollmentStatus: string }>>(Prisma.sql`
          SELECT enrollment_status AS enrollmentStatus
          FROM class_students
          WHERE class_id = ${classId} AND student_id = ${studentId}
          FOR UPDATE
        `);
        if (!membership) return "skipped" as const;
        if (membership.enrollmentStatus !== "ACTIVE") return "skipped" as const;
        const changed = await tx.classStudent.updateMany({
          where: { classId, studentId, enrollmentStatus: "ACTIVE" },
          data: { enrollmentStatus: "REMOVED" },
        });
        if (changed.count !== 1) return "skipped" as const;
        await queueEnrollmentRemoval(tx, {
          studentId,
          classId,
          eventAt: new Date(),
          actorUserId: actor.id,
        });
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            action: "roster.student_removed",
            entityType: "Student",
            entityId: studentId,
            contextJson: { classId, bulk: true },
          },
        });
        return "removed" as const;
      });
      summary[result] += 1;
    } catch {
      summary.failed += 1;
    }
  }
  return summary;
}

export async function bulkRestoreEnrollments(
  actor: Actor,
  classId: string,
  studentIds: string[],
): Promise<BulkEnrollmentSummary> {
  await getClassWorkspace(actor, classId);
  const summary: BulkEnrollmentSummary = {
    removed: 0,
    restored: 0,
    resent: 0,
    skipped: 0,
    failed: 0,
  };
  for (const studentId of [...new Set(studentIds)].slice(0, MAX_BULK_STUDENTS)) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        await lockActiveActor(tx, actor);
        const [membership] = await tx.$queryRaw<Array<{ enrollmentStatus: string }>>(Prisma.sql`
          SELECT enrollment_status AS enrollmentStatus
          FROM class_students
          WHERE class_id = ${classId} AND student_id = ${studentId}
          FOR UPDATE
        `);
        if (!membership) return "skipped" as const;
        if (membership.enrollmentStatus === "ACTIVE") return "skipped" as const;
        const changed = await tx.classStudent.updateMany({
          where: { classId, studentId, enrollmentStatus: "REMOVED" },
          data: { enrollmentStatus: "ACTIVE" },
        });
        if (changed.count !== 1) return "skipped" as const;
        await queueEnrollmentWelcome(tx, {
          studentId,
          classId,
          eventAt: new Date(),
          actorUserId: actor.id,
        });
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            action: "roster.student_restored",
            entityType: "Student",
            entityId: studentId,
            contextJson: { classId, bulk: true },
          },
        });
        return "restored" as const;
      });
      summary[result] += 1;
    } catch {
      summary.failed += 1;
    }
  }
  return summary;
}

export async function bulkResendWelcome(
  actor: Actor,
  classId: string,
  studentIds: string[],
): Promise<BulkEnrollmentSummary> {
  await getClassWorkspace(actor, classId);
  const summary: BulkEnrollmentSummary = {
    removed: 0,
    restored: 0,
    resent: 0,
    skipped: 0,
    failed: 0,
  };
  for (const studentId of [...new Set(studentIds)].slice(0, MAX_BULK_STUDENTS)) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        await lockActiveActor(tx, actor);
        const membership = await tx.classStudent.findUnique({
          where: { classId_studentId: { classId, studentId } },
          select: { enrollmentStatus: true },
        });
        if (!membership || membership.enrollmentStatus !== "ACTIVE") return "skipped" as const;
        const recent = await tx.enrollmentNotification.findFirst({
          where: {
            classId,
            studentId,
            type: "STUDENT_WELCOME",
            status: { in: ["PENDING", "PROCESSING", "RETRY_SCHEDULED"] },
            createdAt: { gte: new Date(Date.now() - 2 * 60 * 1000) },
          },
          select: { id: true },
        });
        if (recent) return "skipped" as const;
        const queued = await queueEnrollmentWelcome(tx, {
          studentId,
          classId,
          eventAt: new Date(),
          actorUserId: actor.id,
        });
        if (!queued) return "skipped" as const;
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            action: "roster.welcome_resent",
            entityType: "Student",
            entityId: studentId,
            contextJson: { classId, notificationId: queued.id, bulk: true },
          },
        });
        return "resent" as const;
      });
      summary[result] += 1;
    } catch {
      summary.failed += 1;
    }
  }
  return summary;
}
