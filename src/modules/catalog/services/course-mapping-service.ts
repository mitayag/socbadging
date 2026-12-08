import "server-only";

import {
  buildCourseMappingReport,
  type CourseMappingReport,
} from "@/modules/catalog/course-mapping";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export {
  buildCourseMappingReport,
  normalizeCourseMappingKey,
  type CourseMappingClass,
  type CourseMappingConfidence,
  type CourseMappingCourse,
  type CourseMappingReport,
  type CourseMappingStatus,
  type CourseMappingSuggestion,
} from "@/modules/catalog/course-mapping";

export async function getLegacyCourseMappingReport(actor: Actor) {
  requireRole(actor, "ADMIN");
  const [classes, courses] = await Promise.all([
    prisma.class.findMany({
      select: { id: true, courseId: true, courseCode: true, title: true, deletedAt: true },
      orderBy: [{ courseCode: "asc" }, { section: "asc" }, { id: "asc" }],
    }),
    prisma.course.findMany({
      select: { id: true, code: true, normalizedCode: true, title: true, status: true },
      orderBy: [{ code: "asc" }, { id: "asc" }],
    }),
  ]);
  return buildCourseMappingReport({ classes, courses });
}

export async function applyLegacyCourseMapping(actor: Actor, report: CourseMappingReport) {
  requireRole(actor, "ADMIN");
  const applicable = report.suggestions.filter(
    (suggestion) =>
      suggestion.status === "UNIQUE_CODE_MATCH" &&
      suggestion.confidence === "HIGH" &&
      suggestion.proposedCourseId,
  );
  if (!applicable.length) return { applied: 0, classIds: [] as string[] };

  const appliedIds: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const suggestion of applicable) {
      const course = await tx.course.findUnique({
        where: { id: suggestion.proposedCourseId! },
        select: { id: true, code: true, title: true, status: true },
      });
      if (!course || course.status !== "ACTIVE") continue;
      const current = await tx.class.findUnique({
        where: { id: suggestion.classId },
        select: { id: true, courseId: true, deletedAt: true },
      });
      if (!current || current.courseId || current.deletedAt) continue;
      await tx.class.update({
        where: { id: current.id },
        data: { courseId: course.id, courseCode: course.code, title: course.title },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "class.course_mapped",
          entityType: "Class",
          entityId: current.id,
          contextJson: {
            source: "hf04_legacy_mapping",
            courseId: course.id,
            courseCode: course.code,
            previousCourseId: null,
          },
        },
      });
      appliedIds.push(current.id);
    }
  });
  return { applied: appliedIds.length, classIds: appliedIds };
}
