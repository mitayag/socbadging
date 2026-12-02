import "server-only";

import { z } from "zod";

import { AuthorizationError, requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { writeStructuredLog } from "@/platform/logging/structured-log";

import {
  IssuanceValidationError,
  SignedIssuanceError,
  issueSignedBadge,
  issueSignedBadgeForTest,
  type SignedIssuanceSigner,
} from "./signed-issuance-service";

export type DirectIssuanceStatus = "issued" | "duplicate" | "skipped" | "failed";

export type DirectIssuanceItem = {
  studentId: string;
  studentNumber: string;
  displayName: string;
  status: DirectIssuanceStatus;
  message: string;
  issuanceId?: string;
  publicId?: string;
};

export type DirectIssuanceSummary = {
  badgeTemplateId: string;
  badgeName: string;
  total: number;
  issued: number;
  duplicates: number;
  skipped: number;
  failed: number;
  items: DirectIssuanceItem[];
};

export type DirectIssueActionState = {
  status: "idle" | "error" | "summary";
  message: string;
  summary?: DirectIssuanceSummary;
};

const directIssuanceSchema = z.object({
  classId: z.string().trim().min(1).max(191),
  badgeTemplateId: z.string().trim().min(1).max(191),
  studentIds: z.array(z.string().trim().min(1).max(191)).min(1).max(100),
});

export async function issueDirectBadge(
  actor: Actor,
  raw: unknown,
  signer?: SignedIssuanceSigner,
): Promise<DirectIssuanceSummary> {
  const faculty = requireRole(actor, "FACULTY");
  const input = directIssuanceSchema.parse(raw);
  const studentIds = [...new Set(input.studentIds)];
  if (!studentIds.length) throw new Error("Select at least one student.");

  const classRecord = await prisma.class.findUniqueOrThrow({
    where: { id: input.classId },
    select: { id: true, ownerUserId: true, status: true },
  });
  if (classRecord.ownerUserId !== faculty.id) {
    throw new AuthorizationError("You can only issue badges for your own classes.");
  }
  if (classRecord.status !== "ACTIVE") throw new Error("Class is not active.");
  const badge = await prisma.badgeTemplate.findFirst({
    where: {
      id: input.badgeTemplateId,
      classId: classRecord.id,
      ownerUserId: faculty.id,
      status: "ACTIVE",
    },
    select: { id: true, name: true },
  });
  if (!badge) throw new Error("The selected badge is not available for this class.");

  const enrollments = await prisma.classStudent.findMany({
    where: { classId: classRecord.id, studentId: { in: studentIds } },
    select: {
      studentId: true,
      enrollmentStatus: true,
      student: { select: { studentNumber: true, firstName: true, lastName: true } },
    },
  });
  const enrollmentByStudent = new Map(enrollments.map((row) => [row.studentId, row]));

  const items: DirectIssuanceItem[] = [];
  for (const studentId of studentIds) {
    const enrollment = enrollmentByStudent.get(studentId);
    if (!enrollment) {
      items.push({
        studentId,
        studentNumber: "—",
        displayName: "Unknown student",
        status: "skipped",
        message: "Student is not enrolled in this class.",
      });
      continue;
    }
    const base = {
      studentId,
      studentNumber: enrollment.student.studentNumber,
      displayName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
    };
    if (enrollment.enrollmentStatus !== "ACTIVE") {
      items.push({
        ...base,
        status: "skipped",
        message: "Student enrollment is not active.",
      });
      continue;
    }
    try {
      const issueInput = {
        classId: classRecord.id,
        badgeTemplateId: badge.id,
        studentId,
      };
      const result = signer
        ? await issueSignedBadgeForTest(faculty, issueInput, signer)
        : await issueSignedBadge(faculty, issueInput);
      items.push({
        ...base,
        status: result.alreadyIssued ? "duplicate" : "issued",
        message: result.alreadyIssued
          ? "This badge was already issued; the existing credential was retained."
          : "Badge issued successfully.",
        issuanceId: result.issuanceId,
        publicId: result.publicId,
      });
    } catch (error) {
      if (error instanceof IssuanceValidationError || error instanceof AuthorizationError) {
        items.push({ ...base, status: "skipped", message: error.message });
      } else if (error instanceof SignedIssuanceError) {
        items.push({ ...base, status: "failed", message: error.message });
      } else {
        writeStructuredLog("issuance.direct_unexpected_error", {
          errorName: error instanceof Error ? error.name : "Unknown",
        });
        items.push({
          ...base,
          status: "failed",
          message: "The badge could not be issued. No credential was created for this student.",
        });
      }
    }
  }

  const summary: DirectIssuanceSummary = {
    badgeTemplateId: badge.id,
    badgeName: badge.name,
    total: items.length,
    issued: items.filter((item) => item.status === "issued").length,
    duplicates: items.filter((item) => item.status === "duplicate").length,
    skipped: items.filter((item) => item.status === "skipped").length,
    failed: items.filter((item) => item.status === "failed").length,
    items,
  };

  await prisma.auditLog.create({
    data: {
      actorUserId: faculty.id,
      action: "badge.direct_issuance_completed",
      entityType: "Class",
      entityId: classRecord.id,
      contextJson: {
        classId: classRecord.id,
        badgeTemplateId: badge.id,
        requested: studentIds.length,
        issued: summary.issued,
        duplicates: summary.duplicates,
        skipped: summary.skipped,
        failed: summary.failed,
      },
    },
  });

  return summary;
}
