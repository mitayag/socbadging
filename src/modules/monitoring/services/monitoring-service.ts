import "server-only";

import { z } from "zod";

import {
  getPermissionScope,
  requirePermission,
} from "@/modules/access/services/faculty-permission-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

export type MonitoringStatus =
  | "ISSUED"
  | "OUTSTANDING"
  | "OVERDUE"
  | "NOT_YET_DUE"
  | "BADGE_NOT_ASSIGNED"
  | "NO_ELIGIBLE_STUDENTS"
  | "EXEMPT";

export type MonitoringRow = {
  mappingId: string;
  classId: string;
  facultyId: string;
  facultyName: string;
  departmentName: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  academicYear: string;
  term: string;
  gradingPeriod: string;
  badgeDefinitionId: string;
  badgeName: string;
  badgeVersion: number | null;
  assignmentId: string | null;
  deadlineAt: string | null;
  enrolled: number;
  issued: number;
  notIssued: number;
  coverage: number;
  eligibility: "UNKNOWN";
  status: MonitoringStatus;
};

export type MonitoringStudent = {
  classId: string;
  badgeDefinitionId: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  facultyId: string;
  facultyName: string;
  departmentName: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  term: string;
  academicYear: string;
  gradingPeriod: string;
  badgeName: string;
  issuanceStatus: "NOT_ISSUED";
  issuedAt: null;
  reason: string | null;
  reasonNote: string | null;
};

export type MonitoringFilters = {
  query?: string;
  academicYear?: string;
  term?: string;
  gradingPeriod?: string;
  departmentId?: string;
  facultyId?: string;
  courseId?: string;
  classId?: string;
  badgeDefinitionId?: string;
  status?: MonitoringStatus;
  mode?: "requested" | "never";
  page?: number;
  pageSize?: number;
};

export type MonitoringReport = {
  rows: MonitoringRow[];
  students: MonitoringStudent[];
  studentsWithNoBadges: MonitoringStudent[];
  dashboard: {
    monitoredClasses: number;
    zeroIssuanceClasses: number;
    outstandingClasses: number;
    overdueClasses: number;
    unassignedBadges: number;
    zeroIssuanceFaculty: number;
    enrolledStudents: number;
    issuedStudents: number;
    coverage: number;
  };
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

const mappingSchema = z.object({
  courseId: z.string().trim().min(1),
  term: z.string().trim().max(100).optional().or(z.literal("")),
  gradingPeriod: z.string().trim().min(1).max(100),
  badgeDefinitionId: z.string().trim().min(1),
  deadlineAt: z.string().trim().optional().or(z.literal("")),
});

const reasonSchema = z.object({
  classId: z.string().trim().min(1),
  studentId: z.string().trim().optional().or(z.literal("")),
  badgeDefinitionId: z.string().trim().min(1),
  category: z.enum(["NOT_ELIGIBLE", "EXEMPT", "INCOMPLETE", "TRANSFER", "WITHDRAWN", "OTHER"]),
  note: z.string().trim().max(2000).optional().or(z.literal("")),
});

async function scopeFor(actor: Actor) {
  await requirePermission(actor, "monitoring.view");
  const scope = await getPermissionScope(actor, "monitoring.view");
  if (!scope.any) throw new Error("You do not have monitoring access.");
  return scope;
}

function scopedClassWhere(scope: Awaited<ReturnType<typeof getPermissionScope>>, actorId: string) {
  if (scope.school) return {};
  const or: Array<Record<string, unknown>> = [];
  if (scope.departmentIds.length) {
    or.push({ owner: { facultyProfile: { departmentId: { in: scope.departmentIds } } } });
  }
  if (scope.courseIds.length) or.push({ courseId: { in: scope.courseIds } });
  if (scope.classIds.length) or.push({ id: { in: scope.classIds } });
  if (scope.own) or.push({ ownerUserId: actorId });
  return or.length ? { OR: or } : { id: "__no_scope__" };
}

export async function listRequiredBadgeMappings(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.requiredBadgeMapping.findMany({
    where: { active: true },
    include: {
      course: { select: { code: true, title: true } },
      badgeDefinition: {
        select: {
          name: true,
          versions: { where: { status: "APPROVED" }, orderBy: { version: "desc" }, take: 1 },
        },
      },
    },
    orderBy: [{ course: { code: "asc" } }, { gradingPeriod: "asc" }],
  });
}

export async function createRequiredBadgeMapping(actor: Actor, raw: unknown) {
  const admin = requireRole(actor, "ADMIN");
  const input = mappingSchema.parse(raw);
  const [course, badge] = await Promise.all([
    prisma.course.findUniqueOrThrow({ where: { id: input.courseId } }),
    prisma.badgeDefinition.findUniqueOrThrow({
      where: { id: input.badgeDefinitionId },
      include: { versions: { where: { status: "APPROVED" }, take: 1 } },
    }),
  ]);
  if (course.status !== "ACTIVE") throw new Error("Select an active course.");
  if (badge.courseId !== course.id)
    throw new Error("The badge must belong to the selected course.");
  if (badge.status !== "APPROVED" || !badge.versions.length) {
    throw new Error("Only approved badge definitions can be required.");
  }
  const deadlineAt = input.deadlineAt ? new Date(input.deadlineAt) : null;
  if (deadlineAt && Number.isNaN(deadlineAt.valueOf())) throw new Error("Invalid deadline.");
  return prisma.$transaction(async (tx) => {
    const existing = await tx.requiredBadgeMapping.findFirst({
      where: {
        courseId: course.id,
        term: input.term || null,
        gradingPeriod: input.gradingPeriod,
        badgeDefinitionId: badge.id,
      },
    });
    const mapping = existing
      ? await tx.requiredBadgeMapping.update({
          where: { id: existing.id },
          data: { deadlineAt, active: true },
        })
      : await tx.requiredBadgeMapping.create({
          data: {
            courseId: course.id,
            term: input.term || null,
            gradingPeriod: input.gradingPeriod,
            badgeDefinitionId: badge.id,
            deadlineAt,
            createdByUserId: admin.id,
          },
        });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "monitoring.required_badge_configured",
        entityType: "RequiredBadgeMapping",
        entityId: mapping.id,
        contextJson: { courseId: course.id, gradingPeriod: input.gradingPeriod },
      },
    });
    return mapping;
  });
}

export async function setNonIssuanceReason(actor: Actor, raw: unknown) {
  await requirePermission(actor, "monitoring.view");
  const user = actor!;
  const input = reasonSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.monitoringNonIssuanceReason.findFirst({
      where: {
        classId: input.classId,
        studentId: input.studentId || null,
        badgeDefinitionId: input.badgeDefinitionId,
      },
    });
    const reason = existing
      ? await tx.monitoringNonIssuanceReason.update({
          where: { id: existing.id },
          data: { category: input.category, note: input.note || null },
        })
      : await tx.monitoringNonIssuanceReason.create({
          data: {
            classId: input.classId,
            studentId: input.studentId || null,
            badgeDefinitionId: input.badgeDefinitionId,
            category: input.category,
            note: input.note || null,
            createdByUserId: user.id,
          },
        });
    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "monitoring.non_issuance_reason_recorded",
        entityType: "MonitoringNonIssuanceReason",
        entityId: reason.id,
        contextJson: { classId: input.classId, category: input.category },
      },
    });
    return reason;
  });
}

function statusFor(input: {
  assigned: boolean;
  enrolled: number;
  issued: number;
  deadlineAt: Date | null;
  exempt: boolean;
  now: Date;
}): MonitoringStatus {
  if (!input.assigned) return "BADGE_NOT_ASSIGNED";
  if (input.enrolled === 0) return "NO_ELIGIBLE_STUDENTS";
  if (input.issued >= input.enrolled) return "ISSUED";
  if (input.exempt && input.issued + 1 >= input.enrolled) return "EXEMPT";
  if (!input.deadlineAt) return "NOT_YET_DUE";
  return input.now >= input.deadlineAt ? "OVERDUE" : "OUTSTANDING";
}

export async function getMonitoringReport(
  actor: Actor,
  rawFilters: MonitoringFilters = {},
): Promise<MonitoringReport> {
  const scope = await scopeFor(actor);
  const page = Math.max(1, rawFilters.page ?? 1);
  const pageSize = Math.min(5000, Math.max(1, rawFilters.pageSize ?? 25));
  const mappings = await prisma.requiredBadgeMapping.findMany({
    where: {
      active: true,
      ...(rawFilters.courseId ? { courseId: rawFilters.courseId } : {}),
      ...(rawFilters.badgeDefinitionId ? { badgeDefinitionId: rawFilters.badgeDefinitionId } : {}),
      ...(rawFilters.gradingPeriod ? { gradingPeriod: rawFilters.gradingPeriod } : {}),
    },
    include: {
      course: { select: { code: true, title: true } },
      badgeDefinition: {
        select: {
          id: true,
          name: true,
          versions: { where: { status: "APPROVED" }, orderBy: { version: "desc" }, take: 1 },
        },
      },
    },
  });
  const courseIds = [...new Set(mappings.map((mapping) => mapping.courseId))];
  if (!courseIds.length) {
    return {
      rows: [],
      students: [],
      studentsWithNoBadges: [],
      dashboard: {
        monitoredClasses: 0,
        zeroIssuanceClasses: 0,
        outstandingClasses: 0,
        overdueClasses: 0,
        unassignedBadges: 0,
        zeroIssuanceFaculty: 0,
        enrolledStudents: 0,
        issuedStudents: 0,
        coverage: 0,
      },
      page: 1,
      pageSize,
      total: 0,
      totalPages: 1,
    };
  }
  const classes = await prisma.class.findMany({
    where: {
      status: "ACTIVE",
      courseId: { in: courseIds },
      ...(rawFilters.classId ? { id: rawFilters.classId } : {}),
      ...(rawFilters.academicYear ? { academicYear: rawFilters.academicYear } : {}),
      ...(rawFilters.term ? { term: rawFilters.term } : {}),
      ...(rawFilters.facultyId ? { ownerUserId: rawFilters.facultyId } : {}),
      ...(rawFilters.departmentId
        ? { owner: { facultyProfile: { departmentId: rawFilters.departmentId } } }
        : {}),
      ...(rawFilters.query
        ? {
            OR: [
              { courseCode: { contains: rawFilters.query } },
              { title: { contains: rawFilters.query } },
              { section: { contains: rawFilters.query } },
              { owner: { name: { contains: rawFilters.query } } },
            ],
          }
        : {}),
      ...scopedClassWhere(scope, actor.id),
    },
    select: {
      id: true,
      courseId: true,
      courseCode: true,
      title: true,
      section: true,
      term: true,
      academicYear: true,
      owner: {
        select: {
          id: true,
          name: true,
          facultyProfile: { select: { department: { select: { name: true } } } },
        },
      },
    },
    orderBy: [{ courseCode: "asc" }, { section: "asc" }, { id: "asc" }],
  });
  const now = new Date();
  const rows: MonitoringRow[] = [];
  const students: MonitoringStudent[] = [];
  for (const mapping of mappings) {
    const matching = classes.filter(
      (item) => item.courseId === mapping.courseId && (!mapping.term || item.term === mapping.term),
    );
    if (!matching.length) continue;
    const ids = matching.map((item) => item.id);
    const [assignments, enrollments, reasons] = await Promise.all([
      prisma.classBadgeAssignment.findMany({
        where: {
          classId: { in: ids },
          badgeDefinitionId: mapping.badgeDefinitionId,
          status: "ACTIVE",
        },
        select: {
          id: true,
          classId: true,
          badgeTemplateId: true,
          badgeDefinitionVersion: { select: { version: true } },
        },
      }),
      prisma.classStudent.findMany({
        where: { classId: { in: ids }, enrollmentStatus: "ACTIVE" },
        select: {
          classId: true,
          student: { select: { id: true, studentNumber: true, firstName: true, lastName: true } },
        },
        orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
      }),
      prisma.monitoringNonIssuanceReason.findMany({
        where: { classId: { in: ids }, badgeDefinitionId: mapping.badgeDefinitionId },
        select: { classId: true, studentId: true, category: true, note: true },
      }),
    ]);
    const assignmentByClass = new Map(assignments.map((item) => [item.classId, item]));
    const templateIds = assignments
      .map((item) => item.badgeTemplateId)
      .filter((value): value is string => Boolean(value));
    const issuances = templateIds.length
      ? await prisma.badgeIssuance.findMany({
          where: {
            classId: { in: ids },
            badgeTemplateId: { in: templateIds },
            status: "ACTIVE",
          },
          select: { classId: true, studentId: true },
        })
      : [];
    const reasonsByStudent = new Map(
      reasons
        .filter((item) => item.studentId)
        .map((item) => [`${item.classId}:${item.studentId}`, item]),
    );
    const classReasons = new Map(
      reasons.filter((item) => !item.studentId).map((item) => [item.classId, item]),
    );
    for (const classRecord of matching) {
      const assignment = assignmentByClass.get(classRecord.id);
      const enrolled = enrollments.filter((item) => item.classId === classRecord.id);
      const issued = new Set(
        issuances.filter((item) => item.classId === classRecord.id).map((item) => item.studentId),
      );
      const missing = enrolled.filter((item) => !issued.has(item.student.id));
      const classReason = classReasons.get(classRecord.id);
      const exempt = missing.every((item) => {
        const reason = reasonsByStudent.get(`${classRecord.id}:${item.student.id}`) ?? classReason;
        return reason?.category === "EXEMPT" || reason?.category === "NOT_ELIGIBLE";
      });
      const status = statusFor({
        assigned: Boolean(assignment),
        enrolled: enrolled.length,
        issued: issued.size,
        deadlineAt: mapping.deadlineAt,
        exempt,
        now,
      });
      const row: MonitoringRow = {
        mappingId: mapping.id,
        classId: classRecord.id,
        facultyId: classRecord.owner.id,
        facultyName: classRecord.owner.name,
        departmentName: classRecord.owner.facultyProfile?.department?.name ?? "—",
        courseCode: classRecord.courseCode,
        courseTitle: classRecord.title,
        section: classRecord.section,
        academicYear: classRecord.academicYear,
        term: classRecord.term,
        gradingPeriod: mapping.gradingPeriod,
        badgeDefinitionId: mapping.badgeDefinitionId,
        badgeName: mapping.badgeDefinition.name,
        badgeVersion: assignment?.badgeDefinitionVersion.version ?? null,
        assignmentId: assignment?.id ?? null,
        deadlineAt: mapping.deadlineAt?.toISOString() ?? null,
        enrolled: enrolled.length,
        issued: issued.size,
        notIssued: missing.length,
        coverage: enrolled.length ? Math.round((issued.size / enrolled.length) * 100) : 0,
        eligibility: "UNKNOWN",
        status,
      };
      if (rawFilters.status && row.status !== rawFilters.status) continue;
      const search = rawFilters.query?.toLowerCase();
      if (
        search &&
        !`${row.facultyName} ${row.courseCode} ${row.courseTitle} ${row.badgeName}`
          .toLowerCase()
          .includes(search) &&
        !missing.some((item) =>
          `${item.student.firstName} ${item.student.lastName} ${item.student.studentNumber}`
            .toLowerCase()
            .includes(search),
        )
      ) {
        continue;
      }
      rows.push(row);
      for (const item of missing) {
        const reason = reasonsByStudent.get(`${classRecord.id}:${item.student.id}`) ?? classReason;
        students.push({
          classId: classRecord.id,
          badgeDefinitionId: mapping.badgeDefinitionId,
          studentId: item.student.id,
          studentNumber: item.student.studentNumber,
          studentName: `${item.student.firstName} ${item.student.lastName}`,
          facultyId: classRecord.owner.id,
          facultyName: classRecord.owner.name,
          departmentName: classRecord.owner.facultyProfile?.department?.name ?? "—",
          courseCode: classRecord.courseCode,
          courseTitle: classRecord.title,
          section: classRecord.section,
          term: classRecord.term,
          academicYear: classRecord.academicYear,
          gradingPeriod: mapping.gradingPeriod,
          badgeName: mapping.badgeDefinition.name,
          issuanceStatus: "NOT_ISSUED",
          issuedAt: null,
          reason: reason?.category ?? null,
          reasonNote: reason?.note ?? null,
        });
      }
    }
  }
  rows.sort((left, right) =>
    `${left.facultyName} ${left.courseCode} ${left.section}`.localeCompare(
      `${right.facultyName} ${right.courseCode} ${right.section}`,
    ),
  );
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const enrolledStudents = rows.reduce((sum, row) => sum + row.enrolled, 0);
  const issuedStudents = rows.reduce((sum, row) => sum + row.issued, 0);
  let studentsWithNoBadges: MonitoringStudent[] = [];
  if (rawFilters.mode === "never") {
    const issued = await prisma.badgeIssuance.findMany({
      where: { class: { courseId: { in: courseIds } }, status: "ACTIVE" },
      select: { studentId: true },
      distinct: ["studentId"],
    });
    const issuedIds = new Set(issued.map((item) => item.studentId));
    const noBadge = students.filter((item) => !issuedIds.has(item.studentId));
    const seen = new Set<string>();
    studentsWithNoBadges = noBadge
      .filter((item) => {
        if (seen.has(item.studentId)) return false;
        seen.add(item.studentId);
        return true;
      })
      .slice(0, 500);
  }
  return {
    rows: rows.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    students,
    studentsWithNoBadges,
    dashboard: {
      monitoredClasses: new Set(rows.map((row) => row.classId)).size,
      zeroIssuanceClasses: rows.filter((row) => row.issued === 0).length,
      outstandingClasses: rows.filter(
        (row) => row.status === "OUTSTANDING" || row.status === "NOT_YET_DUE",
      ).length,
      overdueClasses: rows.filter((row) => row.status === "OVERDUE").length,
      unassignedBadges: rows.filter((row) => row.status === "BADGE_NOT_ASSIGNED").length,
      zeroIssuanceFaculty: new Set(
        rows.filter((row) => row.issued === 0).map((row) => row.facultyName),
      ).size,
      enrolledStudents,
      issuedStudents,
      coverage: enrolledStudents ? Math.round((issuedStudents / enrolledStudents) * 100) : 0,
    },
    page: currentPage,
    pageSize,
    total,
    totalPages,
  };
}

export async function listApprovedBadgeOptions(actor: Actor) {
  requireRole(actor, "ADMIN");
  return prisma.badgeDefinition.findMany({
    where: { status: "APPROVED", versions: { some: { status: "APPROVED" } } },
    select: { id: true, name: true, courseId: true },
    orderBy: [{ name: "asc" }],
    take: 500,
  });
}
