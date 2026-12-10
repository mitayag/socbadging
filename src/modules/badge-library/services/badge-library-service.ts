import "server-only";

import { Prisma, type BadgeDefinitionStatus } from "@prisma/client";
import { z } from "zod";

import {
  hasInstitutionPermission,
  hasPermission,
  getReviewScope,
  requireInstitutionPermission,
  requirePermission,
} from "@/modules/access/services/faculty-permission-service";
import {
  AuthorizationError,
  requireInternalActor,
  requireRole,
  requireStaff,
} from "@/modules/identity/policies/authorization";
import { isCourseEligibleForActor } from "@/modules/catalog/services/course-service";
import type { Actor } from "@/modules/identity/types";
import { validateRichTextField, richTextToPlainText } from "@/modules/badge-library/rich-text";
import { getPublicSystemSettings } from "@/modules/settings/services/system-settings-service";
import { prisma } from "@/platform/db/prisma";
import { lockActiveActor } from "@/platform/db/actor-lock";
import { validateBadgeImage } from "@/platform/storage/image-validation";
import { putBadgeImage } from "@/platform/storage/local-storage";

export const badgeLibraryPageSizes = [5, 10, 25, 50] as const;
export type BadgeLibraryPageSize = (typeof badgeLibraryPageSizes)[number];
export type BadgeLibrarySort = "updated" | "name" | "course" | "status";
export type BadgeLibraryScope = "library" | "mine" | "queue";

export type BadgeLibraryFilters = {
  query?: string;
  courseId?: string;
  status?: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ARCHIVED";
  scope?: BadgeLibraryScope;
  sort?: BadgeLibrarySort;
  page?: number;
  pageSize?: BadgeLibraryPageSize;
};

const versionInputSchema = z.object({
  courseId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(191),
  description: z.string().trim().min(10).max(20000),
  criteria: z.string().trim().min(10).max(30000),
  skills: z.string().trim().max(1000).optional().or(z.literal("")),
  alignmentName: z.string().trim().max(191).optional().or(z.literal("")),
  alignmentUrl: z.union([z.url(), z.literal("")]).optional(),
  validityDays: z.union([z.coerce.number().int().min(1).max(3650), z.literal("")]).optional(),
});

const decisionSchema = z.enum(["APPROVED", "REJECTED", "ARCHIVED"]);

function metadataObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

function metadataFor(
  input: z.infer<typeof versionInputSchema>,
  existing?: Prisma.JsonValue | null,
) {
  const values = (input.skills ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const metadata: Record<string, unknown> = { ...metadataObject(existing), skills: values };
  const alignmentName = (input.alignmentName ?? "").trim();
  if (alignmentName) {
    const alignmentUrl = (input.alignmentUrl ?? "").trim();
    metadata.alignment = alignmentUrl
      ? { name: alignmentName, url: alignmentUrl }
      : { name: alignmentName };
  } else {
    delete metadata.alignment;
  }
  return metadata as Prisma.InputJsonObject;
}

function rejectionReasonFor(note: string | undefined) {
  return note?.trim() || null;
}

function normalizeVersionContent(input: z.infer<typeof versionInputSchema>) {
  const description = validateRichTextField(input.description, {
    label: "Description",
    min: 10,
    max: 4000,
  });
  const criteria = validateRichTextField(input.criteria, {
    label: "Criteria",
    min: 10,
    max: 8000,
  });
  return {
    ...input,
    description,
    criteriaHtml: criteria,
    criteriaText: richTextToPlainText(criteria),
  };
}

async function authoritativeIssuerName() {
  return (await getPublicSystemSettings()).issuerName;
}

export function rollupDefinitionStatus(
  versions: Array<{ status: BadgeDefinitionStatus }>,
): BadgeDefinitionStatus {
  if (versions.some((version) => version.status === "APPROVED")) return "APPROVED";
  if (versions.some((version) => version.status === "PENDING_APPROVAL")) return "PENDING_APPROVAL";
  if (versions.some((version) => version.status === "DRAFT")) return "DRAFT";
  if (versions.some((version) => version.status === "REJECTED")) return "REJECTED";
  return "ARCHIVED";
}

function latestApprovedVersion<T extends { version: number; status: string }>(versions: T[]) {
  return versions
    .filter((version) => version.status === "APPROVED")
    .sort((left, right) => right.version - left.version)[0];
}

function orderBy(sort: BadgeLibrarySort): Prisma.BadgeDefinitionOrderByWithRelationInput[] {
  if (sort === "name") return [{ name: "asc" }, { id: "asc" }];
  if (sort === "course") return [{ course: { code: "asc" } }, { name: "asc" }, { id: "asc" }];
  if (sort === "status") return [{ status: "asc" }, { name: "asc" }, { id: "asc" }];
  return [{ updatedAt: "desc" }, { id: "desc" }];
}

function visibleWhere(
  actor: Actor,
  filters: BadgeLibraryFilters,
  reviewScope: {
    school: boolean;
    departmentIds: string[];
    courseIds: string[];
    own: boolean;
    any: boolean;
  } | null,
): Prisma.BadgeDefinitionWhereInput {
  const scope = filters.scope ?? "library";
  if (actor.role !== "ADMIN" && scope === "queue" && !reviewScope?.any) {
    throw new Error("Administrator access required");
  }
  const where: Prisma.BadgeDefinitionWhereInput = {
    ...(scope === "mine" ? { createdByUserId: actor.id } : {}),
    ...(scope === "queue" ? { versions: { some: { status: "PENDING_APPROVAL" } } } : {}),
    ...(actor.role !== "ADMIN" && scope === "library"
      ? { versions: { some: { status: "APPROVED" } } }
      : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.courseId ? { courseId: filters.courseId } : {}),
    ...(filters.query
      ? {
          OR: [
            { name: { contains: filters.query } },
            { course: { code: { contains: filters.query } } },
            { course: { title: { contains: filters.query } } },
          ],
        }
      : {}),
  };
  if (actor.role !== "ADMIN" && scope === "queue" && reviewScope && !reviewScope.school) {
    const scopeOr: Prisma.BadgeDefinitionWhereInput[] = [];
    if (reviewScope.own) scopeOr.push({ createdByUserId: actor.id });
    if (reviewScope.departmentIds.length) {
      scopeOr.push({
        createdBy: { facultyProfile: { departmentId: { in: reviewScope.departmentIds } } },
      });
    }
    if (reviewScope.courseIds.length) {
      scopeOr.push({ courseId: { in: reviewScope.courseIds } });
    }
    if (!scopeOr.length) throw new Error("Administrator access required");
    where.AND = [{ OR: scopeOr }];
  }
  return where;
}

export async function listBadgeDefinitions(actor: Actor, filters: BadgeLibraryFilters = {}) {
  const staff = requireInternalActor(actor);
  if (staff.role === "STAFF" && (filters.scope ?? "library") === "library") {
    await requireInstitutionPermission(staff, "badge.library.view");
  }
  const pageSize = badgeLibraryPageSizes.includes(filters.pageSize ?? 10)
    ? (filters.pageSize ?? 10)
    : 10;
  const reviewScope =
    staff.role !== "ADMIN" && (filters.scope ?? "library") === "queue"
      ? await getReviewScope(staff)
      : null;
  const where = visibleWhere(actor, filters, reviewScope);
  const total = await prisma.badgeDefinition.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  const items = await prisma.badgeDefinition.findMany({
    where,
    include: {
      course: { select: { id: true, code: true, title: true } },
      createdBy: {
        select: {
          id: true,
          name: true,
          facultyProfile: { select: { departmentId: true } },
        },
      },
      versions: { orderBy: { version: "desc" } },
      _count: { select: { assignments: true } },
    },
    orderBy: orderBy(filters.sort ?? "updated"),
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    items: items.map((item) => ({
      ...item,
      latestApproved: latestApprovedVersion(item.versions),
      latestVersion: item.versions[0],
      pendingVersions: item.versions.filter((version) => version.status === "PENDING_APPROVAL"),
    })),
    page,
    pageSize,
    pageCount,
    total,
    hasNext: page < pageCount,
    hasPrevious: page > 1,
  };
}

export async function getLibrarySummary(actor: Actor) {
  const staff = requireInternalActor(actor);
  if (staff.role === "STAFF") {
    const canView = await hasInstitutionPermission(staff, "badge.library.view");
    const canReview = (await getReviewScope(staff)).any;
    if (!canView && !canReview) {
      throw new AuthorizationError("Badge Library access is not authorized.");
    }
  }
  const canQueue = staff.role === "ADMIN" || (await getReviewScope(staff)).any;
  const [queue, approved, drafts, rejected] = await Promise.all([
    canQueue ? prisma.badgeDefinitionVersion.count({ where: { status: "PENDING_APPROVAL" } }) : 0,
    prisma.badgeDefinition.count({ where: { status: "APPROVED" } }),
    prisma.badgeDefinition.count({
      where: {
        status: "DRAFT",
        ...(staff.role !== "ADMIN" ? { createdByUserId: staff.id } : {}),
      },
    }),
    prisma.badgeDefinition.count({
      where: {
        status: "REJECTED",
        ...(staff.role !== "ADMIN" ? { createdByUserId: staff.id } : {}),
      },
    }),
  ]);
  return { queue, approved, drafts, rejected };
}

export async function getBadgeDefinition(actor: Actor, definitionId: string) {
  const staff = requireInternalActor(actor);
  const definition = await prisma.badgeDefinition.findUniqueOrThrow({
    where: { id: definitionId },
    include: {
      course: { select: { id: true, code: true, title: true, status: true } },
      createdBy: {
        select: {
          id: true,
          name: true,
          facultyProfile: { select: { departmentId: true } },
        },
      },
      versions: {
        orderBy: { version: "desc" },
        include: {
          createdBy: { select: { id: true, name: true } },
          approvedBy: { select: { id: true, name: true } },
          reviews: {
            orderBy: { createdAt: "desc" },
            take: 50,
            include: { actor: { select: { id: true, name: true } } },
          },
        },
      },
      assignments: {
        orderBy: { createdAt: "desc" },
        include: {
          class: {
            select: {
              id: true,
              courseCode: true,
              title: true,
              section: true,
              term: true,
              academicYear: true,
              owner: { select: { id: true, name: true } },
            },
          },
          badgeTemplate: {
            select: {
              id: true,
              status: true,
              _count: { select: { badgeIssuances: true } },
            },
          },
          badgeDefinitionVersion: { select: { version: true } },
        },
      },
    },
  });
  const canReview = await hasPermission(staff, "badge.proposal.review", {
    ownerUserId: definition.createdByUserId,
    departmentId: definition.createdBy.facultyProfile?.departmentId ?? null,
    courseId: definition.courseId,
  });
  if (staff.role === "STAFF") {
    const canView = await hasInstitutionPermission(staff, "badge.library.view");
    if (!canView && !canReview) {
      throw new AuthorizationError("Badge Library access is not authorized.");
    }
  }
  const canSeeUnapproved =
    staff.role === "ADMIN" || definition.createdByUserId === staff.id || canReview;
  if (!canSeeUnapproved && !definition.versions.some((version) => version.status === "APPROVED")) {
    throw new Error("Badge definition not found");
  }
  return definition;
}

export async function detectDuplicateCandidates(
  actor: Actor,
  input: { courseId: string; name: string; criteria: string; imagePath?: string },
) {
  requireStaff(actor);
  const normalizedName = input.name.trim().toLocaleLowerCase("en-US");
  const normalizedCriteria = input.criteria.trim().toLocaleLowerCase("en-US");
  const candidates = await prisma.badgeDefinition.findMany({
    where: { courseId: input.courseId, status: { not: "ARCHIVED" } },
    include: {
      versions: { orderBy: { version: "desc" }, take: 1 },
      course: { select: { code: true, title: true } },
    },
    take: 200,
  });
  return candidates.flatMap((candidate) => {
    const latest = candidate.versions[0];
    const reasons: string[] = [];
    if (candidate.name.trim().toLocaleLowerCase("en-US") === normalizedName)
      reasons.push("same name");
    if (latest?.criteria.trim().toLocaleLowerCase("en-US") === normalizedCriteria)
      reasons.push("same assessment criteria");
    if (input.imagePath && latest?.imagePath === input.imagePath) reasons.push("same artwork");
    return reasons.length ? [{ definition: candidate, reasons }] : [];
  });
}

export async function getBadgeUsage(actor: Actor, definitionId: string) {
  requireRole(actor, "ADMIN");
  const versions = await prisma.badgeDefinitionVersion.findMany({
    where: { badgeDefinitionId: definitionId },
    select: { id: true },
  });
  const versionIds = versions.map((version) => version.id);
  const materialized = await prisma.badgeTemplate.findMany({
    where: { sharedDefinitionVersionId: { in: versionIds } },
    select: { id: true, classId: true },
  });
  const templateIds = materialized.map((template) => template.id);
  const [assignments, activeAssignments, issuances, revoked, distinctClasses, distinctStudents] =
    await Promise.all([
      prisma.classBadgeAssignment.count({ where: { badgeDefinitionId: definitionId } }),
      prisma.classBadgeAssignment.count({
        where: { badgeDefinitionId: definitionId, status: "ACTIVE" },
      }),
      prisma.badgeIssuance.count({ where: { badgeTemplateId: { in: templateIds } } }),
      prisma.badgeIssuance.count({
        where: { badgeTemplateId: { in: templateIds }, status: "REVOKED" },
      }),
      prisma.classBadgeAssignment
        .findMany({
          where: { badgeDefinitionId: definitionId },
          select: { classId: true },
          distinct: ["classId"],
        })
        .then((rows) => rows.length),
      prisma.badgeIssuance
        .findMany({
          where: { badgeTemplateId: { in: templateIds } },
          select: { studentId: true },
          distinct: ["studentId"],
        })
        .then((rows) => rows.length),
    ]);
  return {
    assignments,
    activeAssignments,
    materializedTemplates: materialized.length,
    issuances,
    revoked,
    distinctClasses,
    distinctStudents,
  };
}

export async function createBadgeDefinition(actor: Actor, raw: unknown, file?: File) {
  const staff = requireStaff(actor);
  const input = normalizeVersionContent(versionInputSchema.parse(raw));
  const course = await prisma.course.findUnique({ where: { id: input.courseId } });
  if (!course) throw new Error("Select a course from the centralized catalog.");
  if (course.status !== "ACTIVE") throw new Error("Badges can only be created for active courses.");
  if (!(await isCourseEligibleForActor(staff, course.id))) {
    throw new AuthorizationError(
      "You are not authorized to propose a badge for a course outside your teaching scope.",
    );
  }
  if (!file?.size) throw new Error("Badge artwork is required");
  const buffer = Buffer.from(await file.arrayBuffer());
  const image = await validateBadgeImage(buffer, file.name);
  const imagePath = await putBadgeImage(buffer, image.extension);
  const duplicates = await detectDuplicateCandidates(actor, {
    courseId: input.courseId,
    name: input.name,
    criteria: input.criteriaText,
    imagePath,
  });
  const issuingInstitution = await authoritativeIssuerName();
  const result = await prisma.$transaction(async (tx) => {
    const definition = await tx.badgeDefinition.create({
      data: {
        courseId: input.courseId,
        name: input.name,
        createdByUserId: staff.id,
        status: "DRAFT",
      },
    });
    const version = await tx.badgeDefinitionVersion.create({
      data: {
        badgeDefinitionId: definition.id,
        version: 1,
        name: input.name,
        description: input.description,
        competencies: "",
        assessmentCriteria: input.criteriaHtml,
        gradingPeriod: null,
        issuingInstitution,
        validityDays: input.validityDays === "" ? null : (input.validityDays ?? null),
        imagePath,
        criteria: input.criteriaText,
        metadataJson: metadataFor(input),
        status: "DRAFT",
        createdByUserId: staff.id,
      },
    });
    await tx.badgeDefinitionReview.create({
      data: {
        badgeDefinitionVersionId: version.id,
        actorUserId: staff.id,
        decision: "VERSION_CREATED",
        note: "Initial draft",
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.library_created",
        entityType: "BadgeDefinition",
        entityId: definition.id,
        contextJson: { courseId: input.courseId, version: 1 },
      },
    });
    return { definition, version };
  });
  return { ...result, duplicates };
}

export async function reviseBadgeDefinition(
  actor: Actor,
  definitionId: string,
  raw: unknown,
  file?: File | null,
) {
  const staff = requireStaff(actor);
  const definition = await prisma.badgeDefinition.findUniqueOrThrow({
    where: { id: definitionId },
    include: { versions: { orderBy: { version: "desc" } } },
  });
  const isOwner = definition.createdByUserId === staff.id;
  if (staff.role !== "ADMIN" && !isOwner) {
    throw new Error("Only badge owners or administrators can create a new badge version.");
  }
  if (definition.status === "ARCHIVED") throw new Error("Archived badges cannot be revised.");
  const input = normalizeVersionContent(versionInputSchema.parse(raw));
  if (input.courseId !== definition.courseId) {
    throw new Error("A badge version must remain associated with its original course.");
  }
  const latest = definition.versions[0];
  let imagePath = latest?.imagePath;
  if (file?.size) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const image = await validateBadgeImage(buffer, file.name);
    imagePath = await putBadgeImage(buffer, image.extension);
  }
  if (!imagePath) throw new Error("Badge artwork is required");
  const nextVersion = (latest?.version ?? 0) + 1;
  const issuingInstitution = latest?.issuingInstitution ?? (await authoritativeIssuerName());
  const result = await prisma.$transaction(async (tx) => {
    const version = await tx.badgeDefinitionVersion.create({
      data: {
        badgeDefinitionId: definitionId,
        version: nextVersion,
        name: input.name,
        description: input.description,
        competencies: latest?.competencies ?? "",
        assessmentCriteria: input.criteriaHtml,
        gradingPeriod: latest?.gradingPeriod ?? null,
        issuingInstitution,
        validityDays: input.validityDays === "" ? null : (input.validityDays ?? null),
        imagePath,
        criteria: input.criteriaText,
        metadataJson: metadataFor(input, latest?.metadataJson),
        status: "DRAFT",
        createdByUserId: staff.id,
      },
    });
    await tx.badgeDefinitionReview.create({
      data: {
        badgeDefinitionVersionId: version.id,
        actorUserId: staff.id,
        decision: "VERSION_CREATED",
        note: "New version created without changing issued credentials",
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.version_created",
        entityType: "BadgeDefinitionVersion",
        entityId: version.id,
        contextJson: { badgeDefinitionId: definitionId, version: nextVersion },
      },
    });
    if (definition.status !== "APPROVED") {
      await tx.badgeDefinition.update({ where: { id: definitionId }, data: { status: "DRAFT" } });
    }
    return version;
  });
  const duplicates = await detectDuplicateCandidates(actor, {
    courseId: input.courseId,
    name: input.name,
    criteria: input.criteriaText,
    imagePath,
  });
  return { version: result, duplicates };
}

export async function submitBadgeDefinition(actor: Actor, definitionId: string, note?: string) {
  const staff = requireStaff(actor);
  const definition = await prisma.badgeDefinition.findUniqueOrThrow({
    where: { id: definitionId },
    include: { versions: { orderBy: { version: "desc" } } },
  });
  if (staff.role !== "ADMIN" && definition.createdByUserId !== staff.id) {
    throw new Error("You can only submit your own badge proposals.");
  }
  const latest = definition.versions[0];
  if (!latest) throw new Error("Badge definition has no version to submit.");
  if (latest.status !== "DRAFT" && latest.status !== "REJECTED") {
    throw new Error("Only draft or rejected versions can be submitted for approval.");
  }
  return prisma.$transaction(async (tx) => {
    const version = await tx.badgeDefinitionVersion.update({
      where: { id: latest.id },
      data: { status: "PENDING_APPROVAL", rejectionReason: null },
    });
    await tx.badgeDefinitionReview.create({
      data: {
        badgeDefinitionVersionId: latest.id,
        actorUserId: staff.id,
        decision: "SUBMITTED",
        note: note?.trim() || null,
      },
    });
    await tx.badgeDefinition.update({
      where: { id: definitionId },
      data: {
        status: rollupDefinitionStatus(
          definition.versions.map((item) => ({
            status: item.id === latest.id ? "PENDING_APPROVAL" : item.status,
          })),
        ),
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.submitted",
        entityType: "BadgeDefinition",
        entityId: definitionId,
        contextJson: { version: latest.version },
      },
    });
    return version;
  });
}

export async function reviewBadgeDefinition(
  actor: Actor,
  versionId: string,
  rawDecision: unknown,
  note?: string,
  hooks?: { beforeActorLock?: () => Promise<void> },
) {
  const staff = requireStaff(actor);
  const decision = decisionSchema.parse(rawDecision);
  const version = await prisma.badgeDefinitionVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: {
      badgeDefinition: {
        include: { versions: { orderBy: { version: "desc" } } },
      },
    },
  });
  if (decision === "ARCHIVED") {
    requireRole(staff, "ADMIN");
  } else {
    const creator = await prisma.user.findUnique({
      where: { id: version.createdByUserId },
      select: { facultyProfile: { select: { departmentId: true } } },
    });
    await requirePermission(
      staff,
      decision === "APPROVED" ? "badge.proposal.approve" : "badge.proposal.reject",
      {
        ownerUserId: version.createdByUserId,
        departmentId: creator?.facultyProfile?.departmentId ?? null,
        courseId: version.badgeDefinition.courseId,
      },
    );
    if (
      staff.role !== "ADMIN" &&
      (version.createdByUserId === staff.id || version.badgeDefinition.createdByUserId === staff.id)
    ) {
      throw new Error("You cannot approve or reject your own badge proposal.");
    }
  }
  if (version.badgeDefinition.status === "ARCHIVED") {
    throw new Error("Archived badges cannot be reviewed.");
  }
  if (decision === "APPROVED" && version.status !== "PENDING_APPROVAL") {
    throw new Error("Only submitted versions can be approved.");
  }
  if (decision === "REJECTED" && !rejectionReasonFor(note)) {
    throw new Error("A rejection reason is required.");
  }
  return prisma.$transaction(async (tx) => {
    if (hooks?.beforeActorLock) await hooks.beforeActorLock();
    await lockActiveActor(tx, staff);
    const [lockedVersion] = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
      SELECT status
      FROM badge_definition_versions
      WHERE id = ${versionId}
      FOR UPDATE
    `);
    if (!lockedVersion) throw new Error("Badge version not found.");
    if (decision === "APPROVED" && lockedVersion.status !== "PENDING_APPROVAL") {
      throw new Error("Only submitted versions can be approved.");
    }
    if (decision === "REJECTED" && lockedVersion.status === "ARCHIVED") {
      throw new Error("Archived badges cannot be reviewed.");
    }
    const updated = await tx.badgeDefinitionVersion.update({
      where: { id: versionId },
      data:
        decision === "APPROVED"
          ? {
              status: "APPROVED",
              approvedByUserId: actor.id,
              approvedAt: new Date(),
              rejectionReason: null,
            }
          : decision === "REJECTED"
            ? { status: "REJECTED", rejectionReason: rejectionReasonFor(note) }
            : { status: "ARCHIVED" },
    });
    await tx.badgeDefinitionReview.create({
      data: {
        badgeDefinitionVersionId: versionId,
        actorUserId: actor.id,
        decision,
        note: note?.trim() || null,
      },
    });
    if (decision === "APPROVED") {
      await tx.badgeDefinitionReview.create({
        data: {
          badgeDefinitionVersionId: versionId,
          actorUserId: actor.id,
          decision: "PUBLISHED",
          note: "Approved version published to the shared badge library",
        },
      });
    }
    const currentVersions = await tx.badgeDefinitionVersion.findMany({
      where: { badgeDefinitionId: version.badgeDefinitionId },
      select: { id: true, status: true },
    });
    const nextVersions = currentVersions.map((item) => ({
      status: item.id === versionId ? updated.status : item.status,
    }));
    await tx.badgeDefinition.update({
      where: { id: version.badgeDefinitionId },
      data: { status: rollupDefinitionStatus(nextVersions) },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action:
          decision === "APPROVED"
            ? "badge.version_approved"
            : decision === "REJECTED"
              ? "badge.version_rejected"
              : "badge.version_archived",
        entityType: "BadgeDefinitionVersion",
        entityId: versionId,
        contextJson: { badgeDefinitionId: version.badgeDefinitionId, version: version.version },
      },
    });
    return updated;
  });
}

export async function archiveBadgeDefinition(actor: Actor, definitionId: string, reason?: string) {
  requireRole(actor, "ADMIN");
  return prisma.$transaction(async (tx) => {
    const assignmentIds = await tx.classBadgeAssignment.findMany({
      where: { badgeDefinitionId: definitionId, status: "ACTIVE" },
      select: { id: true, badgeTemplateId: true },
    });
    const templateIds = assignmentIds
      .map((assignment) => assignment.badgeTemplateId)
      .filter((value): value is string => Boolean(value));
    await tx.classBadgeAssignment.updateMany({
      where: { id: { in: assignmentIds.map((assignment) => assignment.id) } },
      data: { status: "ARCHIVED", archivedAt: new Date() },
    });
    if (templateIds.length) {
      await tx.badgeTemplate.updateMany({
        where: { id: { in: templateIds } },
        data: { status: "ARCHIVED" },
      });
    }
    const versions = await tx.badgeDefinitionVersion.findMany({
      where: { badgeDefinitionId: definitionId, status: "APPROVED" },
      select: { id: true },
    });
    await tx.badgeDefinitionVersion.updateMany({
      where: { id: { in: versions.map((version) => version.id) } },
      data: { status: "ARCHIVED" },
    });
    if (versions.length) {
      await tx.badgeDefinitionReview.createMany({
        data: versions.map((version) => ({
          badgeDefinitionVersionId: version.id,
          actorUserId: actor.id,
          decision: "ARCHIVED" as const,
          note: reason?.trim() || "Badge definition archived",
        })),
      });
    }
    const definition = await tx.badgeDefinition.update({
      where: { id: definitionId },
      data: { status: "ARCHIVED" },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "badge.library_archived",
        entityType: "BadgeDefinition",
        entityId: definitionId,
        contextJson: { archivedAssignments: assignmentIds.length },
      },
    });
    return definition;
  });
}

export async function deleteBadgeDefinitionDraft(
  actor: Actor,
  definitionId: string,
  reason?: string,
) {
  const staff = requireStaff(actor);
  const definition = await prisma.badgeDefinition.findUniqueOrThrow({
    where: { id: definitionId },
    include: { versions: true, assignments: { select: { id: true } } },
  });
  if (staff.role !== "ADMIN" && definition.createdByUserId !== staff.id) {
    throw new Error("You can only delete your own draft badge definition.");
  }
  if (definition.status !== "DRAFT" && definition.status !== "REJECTED") {
    throw new Error("Only draft or rejected badge definitions can be deleted.");
  }
  if (
    definition.versions.some(
      (version) => version.status === "APPROVED" || version.status === "PENDING_APPROVAL",
    )
  ) {
    throw new Error("Badge definitions with approved or pending versions cannot be deleted.");
  }
  if (definition.assignments.length) {
    throw new Error("Assigned badge definitions cannot be deleted. Archive them instead.");
  }
  const versionIds = definition.versions.map((version) => version.id);
  const templateCount = await prisma.badgeTemplate.count({
    where: { sharedDefinitionVersionId: { in: versionIds } },
  });
  if (templateCount) {
    throw new Error("Badge definitions with issued or materialized templates cannot be deleted.");
  }
  return prisma.$transaction(async (tx) => {
    await tx.badgeDefinition.delete({ where: { id: definitionId } });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.draft_deleted",
        entityType: "BadgeDefinition",
        entityId: definitionId,
        contextJson: {
          courseId: definition.courseId,
          name: definition.name,
          versions: definition.versions.map((version) => version.version),
          reason: reason?.trim() || null,
          artworkRetained: definition.versions[0]?.imagePath ?? null,
        },
      },
    });
    return { id: definitionId };
  });
}

export async function deleteBadgeDefinitionVersionDraft(
  actor: Actor,
  versionId: string,
  reason?: string,
) {
  const staff = requireStaff(actor);
  const version = await prisma.badgeDefinitionVersion.findUniqueOrThrow({
    where: { id: versionId },
    include: {
      badgeDefinition: { include: { versions: { orderBy: { version: "desc" } } } },
    },
  });
  const definition = version.badgeDefinition;
  if (staff.role !== "ADMIN" && definition.createdByUserId !== staff.id) {
    throw new Error("You can only delete your own draft badge version.");
  }
  if (definition.status === "APPROVED" && staff.role !== "ADMIN") {
    throw new Error("Only administrators can change an approved shared badge definition.");
  }
  if (version.status !== "DRAFT" && version.status !== "REJECTED") {
    throw new Error("Only draft or rejected versions can be deleted.");
  }
  if (definition.versions.length <= 1) {
    throw new Error("Delete the draft badge definition instead of its only version.");
  }
  const assignments = await prisma.classBadgeAssignment.count({
    where: { badgeDefinitionVersionId: versionId },
  });
  const templates = await prisma.badgeTemplate.findMany({
    where: { sharedDefinitionVersionId: versionId },
    select: { id: true },
  });
  if (assignments || templates.length) {
    throw new Error(
      "This version is referenced by a class assignment or template and cannot be deleted.",
    );
  }
  return prisma.$transaction(async (tx) => {
    await tx.badgeDefinitionVersion.delete({ where: { id: versionId } });
    const remaining = definition.versions.filter((item) => item.id !== versionId);
    await tx.badgeDefinition.update({
      where: { id: definition.id },
      data: { status: rollupDefinitionStatus(remaining) },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.draft_version_deleted",
        entityType: "BadgeDefinitionVersion",
        entityId: versionId,
        contextJson: {
          badgeDefinitionId: definition.id,
          version: version.version,
          reason: reason?.trim() || null,
          artworkRetained: version.imagePath,
        },
      },
    });
    return { id: versionId };
  });
}

export async function listApprovedVersionsForCourse(actor: Actor, courseId: string) {
  requireStaff(actor);
  const definitions = await prisma.badgeDefinition.findMany({
    where: {
      courseId,
      status: "APPROVED",
      versions: { some: { status: "APPROVED" } },
    },
    include: {
      course: { select: { id: true, code: true, title: true } },
      versions: { where: { status: "APPROVED" }, orderBy: { version: "desc" } },
    },
    orderBy: { name: "asc" },
    take: 200,
  });
  return definitions.map((definition) => ({
    definitionId: definition.id,
    name: definition.name,
    course: definition.course,
    version: definition.versions[0],
  }));
}

export async function updateBadgeDefinitionDraft(
  actor: Actor,
  definitionId: string,
  versionId: string,
  raw: unknown,
  file?: File | null,
) {
  const staff = requireStaff(actor);
  const definition = await prisma.badgeDefinition.findUniqueOrThrow({
    where: { id: definitionId },
    include: { versions: { orderBy: { version: "desc" } } },
  });
  if (definition.status === "ARCHIVED") throw new Error("Archived badges cannot be edited.");
  const version = definition.versions.find((item) => item.id === versionId);
  if (!version) throw new Error("Badge version not found.");
  const isOwner = definition.createdByUserId === staff.id;
  if (staff.role !== "ADMIN" && !isOwner) {
    throw new Error("You can only edit badge definitions you own.");
  }
  if (version.status !== "DRAFT" && version.status !== "REJECTED") {
    throw new Error(
      "Approved versions are immutable. Create a new version instead of editing this badge.",
    );
  }
  const input = normalizeVersionContent(versionInputSchema.parse(raw));
  if (input.courseId !== definition.courseId) {
    throw new Error("A badge version must remain associated with its original course.");
  }
  let imagePath = version.imagePath;
  if (file?.size) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const image = await validateBadgeImage(buffer, file.name);
    imagePath = await putBadgeImage(buffer, image.extension);
  }
  return prisma.$transaction(async (tx) => {
    await lockActiveActor(tx, staff);
    const updated = await tx.badgeDefinitionVersion.update({
      where: { id: version.id },
      data: {
        name: input.name,
        description: input.description,
        competencies: version.competencies,
        assessmentCriteria: input.criteriaHtml,
        gradingPeriod: version.gradingPeriod,
        issuingInstitution: version.issuingInstitution,
        validityDays: input.validityDays === "" ? null : (input.validityDays ?? null),
        imagePath,
        criteria: input.criteriaText,
        metadataJson: metadataFor(input, version.metadataJson),
        status: "DRAFT",
        rejectionReason: null,
      },
    });
    if (definition.status === "REJECTED") {
      await tx.badgeDefinition.update({ where: { id: definitionId }, data: { status: "DRAFT" } });
    }
    await tx.auditLog.create({
      data: {
        actorUserId: staff.id,
        action: "badge.version_updated",
        entityType: "BadgeDefinitionVersion",
        entityId: updated.id,
        contextJson: { badgeDefinitionId: definitionId, version: updated.version },
      },
    });
    return updated;
  });
}
