import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireClassOwner, requireStaff } from "@/modules/identity/policies/authorization";
import {
  queueEnrollmentRemoval,
  queueEnrollmentWelcome,
} from "@/modules/notifications/services/enrollment-notification-service";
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
  return requireClassOwner(actor, item.ownerUserId);
}

export async function getClassWorkspace(actor: Actor, classId: string) {
  requireStaff(actor);
  const item = await prisma.class.findUniqueOrThrow({
    where: { id: classId },
    include: { owner: { select: { name: true, email: true } } },
  });
  if (actor.role === "FACULTY") requireClassOwner(actor, item.ownerUserId);
  return item;
}
export const rosterPageSizes = [5, 10, 25, 50] as const;
export type RosterPageSize = (typeof rosterPageSizes)[number];
export type RosterSort = "name" | "studentNumber" | "status";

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
  options: { pageSize?: RosterPageSize; sort?: RosterSort } = {},
) {
  await getClassWorkspace(actor, classId);
  const pageSize = rosterPageSizes.includes(options.pageSize ?? 5) ? (options.pageSize ?? 5) : 5;
  const where: Prisma.ClassStudentWhereInput = {
    classId,
    ...(status ? { enrollmentStatus: status } : {}),
    ...(query
      ? {
          student: {
            OR: [
              { studentNumber: { contains: query } },
              { firstName: { contains: query } },
              { lastName: { contains: query } },
              { email: { contains: query } },
            ],
          },
        }
      : {}),
  };
  const total = await prisma.classStudent.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const rows = await prisma.classStudent.findMany({
    where,
    include: {
      student: {
        include: {
          account: { select: { user: { select: { status: true, email: true } } } },
        },
      },
    },
    orderBy: rosterOrderBy(options.sort ?? "name"),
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
    if (!existingMembership || existingMembership.enrollmentStatus === "REMOVED") {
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
        action: "roster.student_added",
        entityType: "Class",
        entityId: classId,
        contextJson: { studentId: student.id },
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
