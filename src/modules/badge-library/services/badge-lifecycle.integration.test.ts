import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

import {
  deleteBadgeDefinitionDraft,
  deleteBadgeDefinitionVersionDraft,
} from "@/modules/badge-library/services/badge-library-service";
import {
  adoptApprovedVersionForAssignment,
  assignBadgeToClass,
} from "@/modules/badge-library/services/class-badge-assignment-service";
import { createClass } from "@/modules/classes/services/class-service";
import { createCourse, mapClassToCourse } from "@/modules/catalog/services/course-service";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

const suffix = randomUUID().slice(0, 8);
let admin: Actor;
let faculty: Actor;
let courseId = "";
let classId = "";
const userIds: string[] = [];
const definitionIds: string[] = [];

async function subject(label: string, role: "ADMIN" | "FACULTY") {
  const id = `s8d-${label}-${suffix}`;
  const created = await prisma.user.create({
    data: {
      id,
      name: `Stage 8D ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(created.id);
  return { id: created.id, name: created.name, email: created.email, role } satisfies Actor;
}

async function createDefinition(
  status: "DRAFT" | "APPROVED",
  options: { name: string; versions?: number },
) {
  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: `${options.name} ${suffix}`,
      createdByUserId: faculty.id,
      status,
    },
  });
  definitionIds.push(definition.id);
  const total = options.versions ?? 1;
  const versions = [];
  for (let index = 1; index <= total; index += 1) {
    versions.push(
      await prisma.badgeDefinitionVersion.create({
        data: {
          badgeDefinitionId: definition.id,
          version: index,
          name: `${options.name} ${suffix}`,
          description: `<p>Description for ${options.name} with enough text.</p>`,
          competencies: "<ul><li>Testing</li></ul>",
          assessmentCriteria: "<p>Build and test a working application.</p>",
          criteria: "Build and test a working application.",
          gradingPeriod: "Prelim",
          issuingInstitution: "Holy Angel University — School of Computing",
          imagePath: "badges/stage8d-test.png",
          metadataJson: { skills: ["Testing"] },
          status,
          createdByUserId: faculty.id,
          approvedByUserId: status === "APPROVED" ? admin.id : null,
          approvedAt: status === "APPROVED" ? new Date() : null,
        },
      }),
    );
  }
  return { definition, versions };
}

async function safe(operation: () => Promise<unknown>) {
  try {
    await operation();
  } catch {
    // Disposable integration database.
  }
}

beforeAll(async () => {
  admin = await subject("admin", "ADMIN");
  faculty = await subject("faculty", "FACULTY");
  const course = await createCourse(admin, {
    code: `S8D-${suffix}`,
    title: "Stage 8D Lifecycle",
    description: "Rich text and lifecycle integration",
    programs: "BS Computer Science",
  });
  courseId = course.id;
  const createdClass = await createClass(faculty, {
    classCode: `S8D-${suffix}`,
    courseId: course.id,
    courseCode: course.code,
    title: course.title,
    section: "1",
    term: "First Semester",
    academicYear: "2026-2027",
    description: "",
  });
  classId = createdClass.id;
  await mapClassToCourse(faculty, classId, courseId);
});

afterAll(async () => {
  await safe(() =>
    prisma.auditLog.deleteMany({ where: { actorUserId: { in: [...userIds, faculty.id] } } }),
  );
  await safe(() => prisma.badgeIssuance.deleteMany({ where: { classId } }));
  await safe(() => prisma.classBadgeAssignment.deleteMany({ where: { classId } }));
  await safe(() => prisma.badgeTemplate.deleteMany({ where: { classId } }));
  await safe(() =>
    prisma.badgeDefinitionVersion.deleteMany({
      where: { badgeDefinitionId: { in: definitionIds } },
    }),
  );
  await safe(() => prisma.badgeDefinition.deleteMany({ where: { id: { in: definitionIds } } }));
  await safe(() => prisma.class.deleteMany({ where: { id: classId } }));
  await safe(() => prisma.course.deleteMany({ where: { id: courseId } }));
  await safe(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }));
});

describe("Stage 8D badge lifecycle", () => {
  it("deletes an eligible draft definition and audits the deletion", async () => {
    const { definition } = await createDefinition("DRAFT", { name: "Deletable draft" });
    await deleteBadgeDefinitionDraft(faculty, definition.id, "Duplicate draft");
    await expect(
      prisma.badgeDefinition.findUnique({ where: { id: definition.id } }),
    ).resolves.toBeNull();
    const audit = await prisma.auditLog.findFirst({
      where: { action: "badge.draft_deleted", entityId: definition.id },
    });
    expect(audit?.actorUserId).toBe(faculty.id);
  });

  it("blocks deleting approved definitions", async () => {
    const { definition } = await createDefinition("APPROVED", { name: "Approved badge" });
    await expect(deleteBadgeDefinitionDraft(faculty, definition.id)).rejects.toThrow(
      /Only draft or rejected/,
    );
  });

  it("deletes only an eligible draft version", async () => {
    const { definition, versions } = await createDefinition("DRAFT", {
      name: "Versioned draft",
      versions: 2,
    });
    await deleteBadgeDefinitionVersionDraft(admin, versions[1]!.id, "Superseded draft");
    const remaining = await prisma.badgeDefinitionVersion.findMany({
      where: { badgeDefinitionId: definition.id },
      orderBy: { version: "asc" },
    });
    expect(remaining.map((version) => version.version)).toEqual([1]);
  });

  it("adopts a newer approved version without rewriting the old version or template", async () => {
    const { definition, versions } = await createDefinition("APPROVED", {
      name: "Adoptable badge",
    });
    await assignBadgeToClass(faculty, classId, versions[0]!.id);
    const assignment = await prisma.classBadgeAssignment.findFirstOrThrow({
      where: { classId, badgeDefinitionId: definition.id },
      include: { badgeTemplate: true },
    });
    const oldTemplateId = assignment.badgeTemplateId;
    const nextVersion = await prisma.badgeDefinitionVersion.create({
      data: {
        badgeDefinitionId: definition.id,
        version: 2,
        name: definition.name,
        description: "<h2>Updated</h2><p>New approved description.</p>",
        competencies: "<ul><li>Testing</li><li>Versioning</li></ul>",
        assessmentCriteria: "<p>Build, test and version an application.</p>",
        criteria: "Build, test and version an application.",
        gradingPeriod: "Midterm",
        issuingInstitution: "Holy Angel University — School of Computing",
        imagePath: "badges/stage8d-test-v2.png",
        metadataJson: { skills: ["Testing", "Versioning"] },
        status: "APPROVED",
        createdByUserId: faculty.id,
        approvedByUserId: admin.id,
        approvedAt: new Date(),
      },
    });

    const result = await adoptApprovedVersionForAssignment(
      faculty,
      classId,
      assignment.id,
      nextVersion.id,
    );
    const updated = await prisma.classBadgeAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    expect(updated.badgeDefinitionVersionId).toBe(nextVersion.id);
    expect(updated.badgeTemplateId).toBe(result.template.id);
    expect(result.template.description).toContain("<h2>Updated</h2>");
    expect(oldTemplateId).toBeTruthy();
    const oldTemplate = await prisma.badgeTemplate.findUniqueOrThrow({
      where: { id: oldTemplateId! },
    });
    expect(oldTemplate.status).toBe("ARCHIVED");
    const original = await prisma.badgeDefinitionVersion.findUniqueOrThrow({
      where: { id: versions[0]!.id },
    });
    expect(original.status).toBe("APPROVED");
    expect(original.version).toBe(1);
  });

  it("rejects adopting a version that is not newer", async () => {
    const { definition, versions } = await createDefinition("APPROVED", {
      name: "Non newer badge",
    });
    await assignBadgeToClass(faculty, classId, versions[0]!.id);
    const assignment = await prisma.classBadgeAssignment.findFirstOrThrow({
      where: { classId, badgeDefinitionId: definition.id },
    });
    await expect(
      adoptApprovedVersionForAssignment(faculty, classId, assignment.id, versions[0]!.id),
    ).rejects.toThrow(/not newer/);
  });
});
