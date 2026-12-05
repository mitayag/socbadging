import "server-only";
import { Prisma } from "@prisma/client";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { requireClassOwner } from "@/modules/identity/policies/authorization";
import { queueEnrollmentWelcome } from "@/modules/notifications/services/enrollment-notification-service";
import { lockActiveActor } from "@/platform/db/actor-lock";
import { validateImportRows, type ValidatedImportRow } from "./roster-validation";

async function owned(actor: Actor, classId: string) {
  const c = await prisma.class.findUniqueOrThrow({
    where: { id: classId },
    select: { ownerUserId: true },
  });
  requireClassOwner(actor, c.ownerUserId);
}
export async function createImportPreview(
  actor: Actor,
  classId: string,
  filename: string,
  rows: string[][],
  mapping: Record<"studentNumber" | "firstName" | "lastName" | "email", number>,
) {
  await owned(actor, classId);
  const validated = validateImportRows(
    rows.map((r) => ({
      studentNumber: r[mapping.studentNumber] ?? "",
      firstName: r[mapping.firstName] ?? "",
      lastName: r[mapping.lastName] ?? "",
      email: r[mapping.email] ?? "",
    })),
  );
  const numbers = validated.map((r) => r.studentNumber).filter(Boolean);
  const [memberships, knownStudents] = await Promise.all([
    prisma.classStudent.findMany({
      where: { classId, student: { studentNumber: { in: numbers } } },
      include: { student: { select: { studentNumber: true } } },
    }),
    prisma.student.findMany({
      where: { studentNumber: { in: numbers } },
      select: { studentNumber: true, firstName: true, lastName: true, email: true },
    }),
  ]);
  const membershipByNumber = new Map(
    memberships.map((membership) => [
      membership.student.studentNumber,
      membership.enrollmentStatus,
    ]),
  );
  const known = new Map(knownStudents.map((s) => [s.studentNumber, s]));
  const finalRows = validated.map((r) => {
    const current = known.get(r.studentNumber);
    const membershipStatus = membershipByNumber.get(r.studentNumber);
    const errors = [...r.errors];
    const identityMismatch = Boolean(
      current &&
      (current.firstName !== r.firstName ||
        current.lastName !== r.lastName ||
        current.email !== r.email),
    );
    if (membershipStatus === "ACTIVE") errors.push("Already enrolled in this class");
    if (identityMismatch) errors.push("Student number exists with different identity details");
    const classification = identityMismatch
      ? "CONFLICT"
      : r.errors.length
        ? "INVALID"
        : membershipStatus === "ACTIVE"
          ? "ALREADY_ACTIVE"
          : membershipStatus === "REMOVED"
            ? "RE_ENROLL"
            : current
              ? "EXISTING"
              : "NEW";
    return { ...r, errors, classification };
  });
  const preview = await prisma.rosterImportPreview.create({
    data: {
      classId,
      actorUserId: actor.id,
      sourceFilename: filename,
      rowsJson: finalRows as unknown as Prisma.InputJsonValue,
      validCount: finalRows.filter((r) => !r.errors.length).length,
      errorCount: finalRows.filter((r) => r.errors.length > 0).length,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "roster.import_previewed",
      entityType: "RosterImportPreview",
      entityId: preview.id,
      contextJson: { classId, validCount: preview.validCount, errorCount: preview.errorCount },
    },
  });
  return { ...preview, rows: finalRows };
}
export async function getImportPreview(actor: Actor, id: string) {
  const p = await prisma.rosterImportPreview.findUniqueOrThrow({ where: { id } });
  await owned(actor, p.classId);
  if (p.actorUserId !== actor.id) throw new Error("Import preview belongs to another user");
  return { ...p, rows: p.rowsJson as unknown as ValidatedImportRow[] };
}
export async function commitImportPreview(actor: Actor, id: string) {
  const preview = await getImportPreview(actor, id);
  if (preview.status !== "READY" || preview.expiresAt <= new Date())
    throw new Error("Import preview is no longer available");
  if (preview.errorCount) throw new Error("Resolve all validation errors before commit");
  return prisma.$transaction(async (tx) => {
    await lockActiveActor(tx, actor);
    const claimed = await tx.rosterImportPreview.updateMany({
      where: { id, status: "READY", expiresAt: { gt: new Date() } },
      data: { status: "COMMITTED", committedAt: new Date() },
    });
    if (claimed.count !== 1) throw new Error("Import preview is no longer available");
    for (const row of preview.rows) {
      const student = await tx.student.upsert({
        where: { studentNumber: row.studentNumber },
        create: {
          studentNumber: row.studentNumber,
          firstName: row.firstName,
          lastName: row.lastName,
          email: row.email,
        },
        update: {},
      });
      const existingMembership = await tx.classStudent.findUnique({
        where: { classId_studentId: { classId: preview.classId, studentId: student.id } },
        select: { enrollmentStatus: true },
      });
      const membership = await tx.classStudent.upsert({
        where: { classId_studentId: { classId: preview.classId, studentId: student.id } },
        create: { classId: preview.classId, studentId: student.id },
        update: { enrollmentStatus: "ACTIVE" },
      });
      if (!existingMembership || existingMembership.enrollmentStatus === "REMOVED") {
        await queueEnrollmentWelcome(tx, {
          studentId: student.id,
          classId: preview.classId,
          eventAt: membership.updatedAt,
          actorUserId: actor.id,
        });
      }
    }
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "roster.import_committed",
        entityType: "RosterImportPreview",
        entityId: id,
        contextJson: { classId: preview.classId, count: preview.validCount },
      },
    });
    return { classId: preview.classId, importedCount: preview.validCount };
  });
}
