import "server-only";

import { z } from "zod";

import {
  getPermissionScope,
  requirePermission,
} from "@/modules/access/services/faculty-permission-service";
import {
  AuthorizationError,
  requireInternalActor,
  requireRole,
} from "@/modules/identity/policies/authorization";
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
    activeEnrolledStudents: number;
    assignedBadges: number;
    issuedCredentials: number;
    studentsWithoutIssued: number;
    classesWithoutIssuance: number;
    classesWithoutAssignedBadges: number;
    studentBadgeOpportunities: number;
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
  const staff = requireInternalActor(actor);
  if (staff.role === "ADMIN") {
    return {
      school: true,
      departmentIds: [] as string[],
      courseIds: [] as string[],
      classIds: [] as string[],
      own: true,
      any: true,
    };
  }
  const scope = await getPermissionScope(staff, "monitoring.view");
  if (staff.role === "STAFF" && !scope.any) {
    throw new AuthorizationError("You do not have permission to view monitoring.");
  }
  return { ...scope, own: true, any: true };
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
  const now = new Date();
  const mappings = await prisma.requiredBadgeMapping.findMany({
    where: {
      active: true,
      ...(rawFilters.courseId ? { courseId: rawFilters.courseId } : {}),
      ...(rawFilters.badgeDefinitionId ? { badgeDefinitionId: rawFilters.badgeDefinitionId } : {}),
      ...(rawFilters.gradingPeriod ? { gradingPeriod: rawFilters.gradingPeriod } : {}),
    },
    include: {
      badgeDefinition: { select: { id: true, name: true } },
    },
    orderBy: [{ gradingPeriod: "asc" }, { id: "asc" }],
  });
  const classes = await prisma.class.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
      ...(rawFilters.classId ? { id: rawFilters.classId } : {}),
      ...(rawFilters.courseId ? { courseId: rawFilters.courseId } : {}),
      ...(rawFilters.academicYear ? { academicYear: rawFilters.academicYear } : {}),
      ...(rawFilters.term ? { term: rawFilters.term } : {}),
      ...(rawFilters.facultyId ? { ownerUserId: rawFilters.facultyId } : {}),
      ...(rawFilters.departmentId
        ? { owner: { facultyProfile: { departmentId: rawFilters.departmentId } } }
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
  const classIds = classes.map((item) => item.id);
  const [assignments, enrollments, reasons] = await Promise.all([
    classIds.length
      ? prisma.classBadgeAssignment.findMany({
          where: {
            classId: { in: classIds },
            status: "ACTIVE",
            ...(rawFilters.badgeDefinitionId
              ? { badgeDefinitionId: rawFilters.badgeDefinitionId }
              : {}),
          },
          select: {
            id: true,
            classId: true,
            badgeDefinitionId: true,
            badgeTemplateId: true,
            badgeDefinition: { select: { id: true, name: true } },
            badgeDefinitionVersion: { select: { version: true } },
          },
        })
      : Promise.resolve([]),
    classIds.length
      ? prisma.classStudent.findMany({
          where: { classId: { in: classIds }, enrollmentStatus: "ACTIVE" },
          select: {
            classId: true,
            student: { select: { id: true, studentNumber: true, firstName: true, lastName: true } },
          },
          orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
        })
      : Promise.resolve([]),
    classIds.length
      ? prisma.monitoringNonIssuanceReason.findMany({
          where: {
            classId: { in: classIds },
            ...(rawFilters.badgeDefinitionId
              ? { badgeDefinitionId: rawFilters.badgeDefinitionId }
              : {}),
          },
          select: {
            classId: true,
            studentId: true,
            badgeDefinitionId: true,
            category: true,
            note: true,
          },
        })
      : Promise.resolve([]),
  ]);
  const templateIds = assignments
    .map((item) => item.badgeTemplateId)
    .filter((value): value is string => Boolean(value));
  const issuances = templateIds.length
    ? await prisma.badgeIssuance.findMany({
        where: {
          classId: { in: classIds },
          badgeTemplateId: { in: templateIds },
          status: "ACTIVE",
        },
        select: { classId: true, studentId: true, badgeTemplateId: true },
      })
    : [];
  const assignmentsByClass = new Map<string, typeof assignments>();
  for (const assignment of assignments) {
    const list = assignmentsByClass.get(assignment.classId) ?? [];
    list.push(assignment);
    assignmentsByClass.set(assignment.classId, list);
  }
  const enrollmentsByClass = new Map<string, typeof enrollments>();
  for (const enrollment of enrollments) {
    const list = enrollmentsByClass.get(enrollment.classId) ?? [];
    list.push(enrollment);
    enrollmentsByClass.set(enrollment.classId, list);
  }
  const issuedKeys = new Set(
    issuances.map((item) => `${item.classId}:${item.badgeTemplateId}:${item.studentId}`),
  );
  const reasonsByStudent = new Map(
    reasons
      .filter((item) => item.studentId)
      .map((item) => [`${item.classId}:${item.badgeDefinitionId}:${item.studentId}`, item]),
  );
  const classReasons = new Map(
    reasons
      .filter((item) => !item.studentId)
      .map((item) => [`${item.classId}:${item.badgeDefinitionId}`, item]),
  );
  const mappingFor = (classRecord: (typeof classes)[number], badgeDefinitionId: string) =>
    mappings.find(
      (mapping) =>
        mapping.courseId === classRecord.courseId &&
        mapping.badgeDefinitionId === badgeDefinitionId &&
        (!mapping.term || mapping.term === classRecord.term),
    ) ?? null;

  const rows: MonitoringRow[] = [];
  const students: MonitoringStudent[] = [];
  const opportunityKeys = new Set<string>();
  let opportunityEnrollments = 0;
  let issuedOpportunities = 0;
  let missingStudents = 0;

  const baseRow = (classRecord: (typeof classes)[number]) => ({
    classId: classRecord.id,
    facultyId: classRecord.owner.id,
    facultyName: classRecord.owner.name,
    departmentName: classRecord.owner.facultyProfile?.department?.name ?? "—",
    courseCode: classRecord.courseCode,
    courseTitle: classRecord.title,
    section: classRecord.section,
    academicYear: classRecord.academicYear,
    term: classRecord.term,
  });

  for (const classRecord of classes) {
    const enrolled = enrollmentsByClass.get(classRecord.id) ?? [];
    const classAssignments = assignmentsByClass.get(classRecord.id) ?? [];
    const assignedBadgeIds = new Set(
      classAssignments.map((assignment) => assignment.badgeDefinitionId),
    );
    const applicableMappings = mappings.filter(
      (mapping) =>
        mapping.courseId === classRecord.courseId &&
        (!mapping.term || mapping.term === classRecord.term),
    );
    for (const assignment of classAssignments) {
      const mapping = mappingFor(classRecord, assignment.badgeDefinitionId);
      const assigned = Boolean(assignment);
      const issued = new Set(
        enrolled
          .filter((item) =>
            issuedKeys.has(`${classRecord.id}:${assignment.badgeTemplateId}:${item.student.id}`),
          )
          .map((item) => item.student.id),
      );
      const missing = enrolled.filter((item) => !issued.has(item.student.id));
      const classReason = classReasons.get(`${classRecord.id}:${assignment.badgeDefinitionId}`);
      const exempt = missing.every((item) => {
        const reason =
          reasonsByStudent.get(
            `${classRecord.id}:${assignment.badgeDefinitionId}:${item.student.id}`,
          ) ?? classReason;
        return reason?.category === "EXEMPT" || reason?.category === "NOT_ELIGIBLE";
      });
      const status = statusFor({
        assigned,
        enrolled: enrolled.length,
        issued: issued.size,
        deadlineAt: mapping?.deadlineAt ?? null,
        exempt,
        now,
      });
      const row: MonitoringRow = {
        ...baseRow(classRecord),
        mappingId: mapping?.id ?? "",
        gradingPeriod: mapping?.gradingPeriod ?? "—",
        badgeDefinitionId: assignment.badgeDefinitionId,
        badgeName: assignment.badgeDefinition.name,
        badgeVersion: assignment.badgeDefinitionVersion.version ?? null,
        assignmentId: assignment.id,
        deadlineAt: mapping?.deadlineAt?.toISOString() ?? null,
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
      opportunityKeys.add(`${classRecord.id}:${assignment.badgeDefinitionId}`);
      opportunityEnrollments += enrolled.length;
      issuedOpportunities += issued.size;
      if (issued.size < enrolled.length) missingStudents += 1;
      for (const item of missing) {
        const reason =
          reasonsByStudent.get(
            `${classRecord.id}:${assignment.badgeDefinitionId}:${item.student.id}`,
          ) ?? classReason;
        students.push({
          classId: classRecord.id,
          badgeDefinitionId: assignment.badgeDefinitionId,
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
          gradingPeriod: mapping?.gradingPeriod ?? "—",
          badgeName: assignment.badgeDefinition.name,
          issuanceStatus: "NOT_ISSUED",
          issuedAt: null,
          reason: reason?.category ?? null,
          reasonNote: reason?.note ?? null,
        });
      }
    }
    for (const mapping of applicableMappings) {
      if (assignedBadgeIds.has(mapping.badgeDefinitionId)) continue;
      rows.push({
        ...baseRow(classRecord),
        mappingId: mapping.id,
        gradingPeriod: mapping.gradingPeriod,
        badgeDefinitionId: mapping.badgeDefinitionId,
        badgeName: mapping.badgeDefinition.name,
        badgeVersion: null,
        assignmentId: null,
        deadlineAt: mapping.deadlineAt?.toISOString() ?? null,
        enrolled: enrolled.length,
        issued: 0,
        notIssued: enrolled.length,
        coverage: 0,
        eligibility: "UNKNOWN",
        status: "BADGE_NOT_ASSIGNED",
      });
    }
    if (!classAssignments.length && !applicableMappings.length) {
      rows.push({
        ...baseRow(classRecord),
        mappingId: "",
        gradingPeriod: "—",
        badgeDefinitionId: "",
        badgeName: "No badge assigned",
        badgeVersion: null,
        assignmentId: null,
        deadlineAt: null,
        enrolled: enrolled.length,
        issued: 0,
        notIssued: enrolled.length,
        coverage: 0,
        eligibility: "UNKNOWN",
        status: "BADGE_NOT_ASSIGNED",
      });
    }
  }
  rows.sort((left, right) =>
    `${left.facultyName} ${left.courseCode} ${left.section} ${left.badgeName}`.localeCompare(
      `${right.facultyName} ${right.courseCode} ${right.section} ${right.badgeName}`,
    ),
  );
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const enrolledStudents = rows.reduce((sum, row) => sum + row.enrolled, 0);
  const issuedStudents = rows.reduce((sum, row) => sum + row.issued, 0);
  const classIdsWithAssignment = new Set(
    rows.filter((row) => row.status !== "BADGE_NOT_ASSIGNED").map((row) => row.classId),
  );
  const classIdsWithIssuance = new Set(
    rows.filter((row) => row.issued > 0).map((row) => row.classId),
  );
  let studentsWithNoBadges: MonitoringStudent[] = [];
  if (rawFilters.mode === "never") {
    const issued = classIds.length
      ? await prisma.badgeIssuance.findMany({
          where: { classId: { in: classIds }, status: "ACTIVE" },
          select: { studentId: true },
          distinct: ["studentId"],
        })
      : [];
    const issuedIds = new Set(issued.map((item) => item.studentId));
    const seen = new Set<string>();
    studentsWithNoBadges = students
      .filter((item) => !issuedIds.has(item.studentId))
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
      monitoredClasses: classes.length,
      zeroIssuanceClasses: rows.filter(
        (row) => row.status !== "BADGE_NOT_ASSIGNED" && row.issued === 0,
      ).length,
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
      coverage:
        opportunityEnrollments > 0
          ? Math.round((issuedOpportunities / opportunityEnrollments) * 100)
          : 0,
      activeEnrolledStudents: enrollments.length,
      assignedBadges: new Set(assignments.map((item) => item.badgeDefinitionId)).size,
      issuedCredentials: new Set(
        issuances.map((item) => `${item.classId}:${item.badgeTemplateId}:${item.studentId}`),
      ).size,
      studentsWithoutIssued: missingStudents,
      classesWithoutIssuance: classIdsWithAssignment.size - classIdsWithIssuance.size,
      classesWithoutAssignedBadges: classes.length - classIdsWithAssignment.size,
      studentBadgeOpportunities: opportunityKeys.size,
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
