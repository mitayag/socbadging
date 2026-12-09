import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { updateBadgeDefinitionDraft } from "./badge-library-service";

const suffix = randomUUID().slice(0, 8);
const userIds: string[] = [];
let courseId = "";
let definitionId = "";
let draftVersionId = "";
let approvedVersionId = "";
let faculty: Actor;
let otherFaculty: Actor;

async function user(label: string): Promise<Actor> {
  const id = `v112b-${label}-${suffix}`;
  await prisma.user.create({
    data: {
      id,
      name: `v1.1.2 badge ${label}`,
      email: `${id}@example.test`,
      normalizedEmail: `${id}@example.test`,
      passwordHash: "not-used-by-integration-test",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  userIds.push(id);
  return { id, name: `v1.1.2 badge ${label}`, email: `${id}@example.test`, role: "FACULTY" };
}

const legacyText = "Achievement one\n\nAchievement one\n\nAchievement two";

function form(overrides: Record<string, string> = {}) {
  return {
    courseId,
    name: "Legacy DART Proficiency",
    description: "<p>Legacy badge description.</p>",
    criteria:
      "<p>Achievement one</p><p>Achievement one</p><p>Achievement two</p><script>alert(1)</script>",
    skills: "Debugging, Testing",
    alignmentName: "SOC Competency Framework",
    alignmentUrl: "https://example.test/framework",
    validityDays: "",
    ...overrides,
  };
}

beforeAll(async () => {
  faculty = await user("faculty");
  otherFaculty = await user("other");
  const course = await prisma.course.create({
    data: {
      code: `V112B-${suffix}`,
      normalizedCode: `v112b-${suffix}`,
      title: "Badge Draft Course",
      description: "Badge draft integration",
    },
  });
  courseId = course.id;
  const definition = await prisma.badgeDefinition.create({
    data: {
      courseId,
      name: "Legacy DART Proficiency",
      createdByUserId: faculty.id,
      status: "DRAFT",
    },
  });
  definitionId = definition.id;
  const draft = await prisma.badgeDefinitionVersion.create({
    data: {
      badgeDefinitionId: definition.id,
      version: 1,
      name: "Legacy DART Proficiency",
      description: legacyText,
      competencies: "Debugging\nTesting",
      assessmentCriteria: legacyText,
      gradingPeriod: "Final",
      criteria: legacyText,
      issuingInstitution: "Holy Angel University",
      imagePath: "badges/legacy-dart.png",
      metadataJson: { skills: ["Legacy"], legacyFlag: "retain-me" },
      status: "DRAFT",
      createdByUserId: faculty.id,
    },
  });
  draftVersionId = draft.id;
  const approved = await prisma.badgeDefinitionVersion.create({
    data: {
      badgeDefinitionId: definition.id,
      version: 2,
      name: "Legacy DART Proficiency",
      description: "Approved content",
      competencies: "Debugging",
      assessmentCriteria: "Approved criteria content",
      criteria: "Approved criteria content",
      issuingInstitution: "Holy Angel University",
      imagePath: "badges/legacy-dart.png",
      status: "APPROVED",
      createdByUserId: faculty.id,
    },
  });
  approvedVersionId = approved.id;
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.badgeDefinitionVersion.deleteMany({ where: { badgeDefinitionId: definitionId } });
  await prisma.badgeDefinition.deleteMany({ where: { id: definitionId } });
  await prisma.course.deleteMany({ where: { id: courseId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("v1.1.2 legacy badge draft editing", () => {
  it("updates legacy draft content and sanitizes unsupported markup", async () => {
    const updated = await updateBadgeDefinitionDraft(faculty, definitionId, draftVersionId, form());
    expect(updated.description).toContain("<p>Legacy badge description.</p>");
    expect(updated.assessmentCriteria).not.toContain("<script");
    expect(updated.criteria).toBe("Achievement one\nAchievement one\nAchievement two");
    const metadata = updated.metadataJson as {
      skills: string[];
      alignment: { name: string; url: string };
      legacyFlag: string;
    };
    expect(metadata.skills).toEqual(["Debugging", "Testing"]);
    expect(metadata.alignment).toEqual({
      name: "SOC Competency Framework",
      url: "https://example.test/framework",
    });
    expect(metadata.legacyFlag).toBe("retain-me");
    expect(updated.competencies).toBe("Debugging\nTesting");
    expect(updated.gradingPeriod).toBe("Final");
    expect(updated.issuingInstitution).toBe("Holy Angel University");
  });

  it("keeps approved versions immutable", async () => {
    await expect(
      updateBadgeDefinitionDraft(faculty, definitionId, approvedVersionId, form()),
    ).rejects.toThrow(/immutable|new version/i);
  });

  it("denies editing another faculty member's badge", async () => {
    await expect(
      updateBadgeDefinitionDraft(otherFaculty, definitionId, draftVersionId, form()),
    ).rejects.toThrow(/only edit badge definitions you own/i);
  });
});
