import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AuthorizationError } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { createBadgeDefinition } from "@/modules/badge-library/services/badge-library-service";
import {
  createClass,
  deleteClass,
  editClass,
  setClassStatus,
} from "@/modules/classes/services/class-service";
import {
  applyLegacyCourseMapping,
  getLegacyCourseMappingReport,
} from "@/modules/catalog/services/course-mapping-service";
import {
  createCourse,
  isCourseEligibleForActor,
  listEligibleCourseOptions,
  mapClassToCourse,
} from "@/modules/catalog/services/course-service";

const suffix = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const courseIds: string[] = [];
const classIds: string[] = [];
const definitionIds: string[] = [];

let admin: Actor;
let faculty: Actor;
let otherFaculty: Actor;

async function subject(label: string, role: "ADMIN" | "FACULTY"): Promise<Actor> {
  const id = `hf04-${label}-${suffix}`;
  const email = `${id}@example.test`;
  const user = await prisma.user.create({
    data: {
      id,
      name: `HF-04 ${label}`,
      email,
      normalizedEmail: email,
      passwordHash: "not-used",
      role,
      status: "ACTIVE",
    },
  });
  userIds.push(user.id);
  return { id: user.id, name: user.name, email: user.email, role };
}

async function makeCourse(code: string, title: string) {
  const course = await createCourse(admin, {
    code,
    title,
    description: `HF-04 ${title}`,
    programs: "BS Computer Science",
  });
  courseIds.push(course.id);
  return course;
}

async function makeClass(
  actor: Actor,
  courseId: string,
  overrides: Partial<{ title: string; section: string; term: string }> = {},
) {
  const item = await createClass(actor, {
    classCode: crypto.randomUUID(),
    courseId,
    courseCode: "ignored-by-authoritative-course",
    title: overrides.title ?? "ETHICAL HACKING SEM 1ST 2026",
    section: overrides.section ?? "A",
    term: overrides.term ?? "First Semester",
    academicYear: "2026-2027",
    description: "",
  });
  classIds.push(item.id);
  return item;
}

const image = new File(
  [readFileSync(resolve(process.cwd(), "public/images/hausoclogo.png"))],
  "hf04-badge.png",
  { type: "image/png" },
);

beforeAll(async () => {
  admin = await subject("admin", "ADMIN");
  faculty = await subject("faculty", "FACULTY");
  otherFaculty = await subject("other", "FACULTY");
});

afterAll(async () => {
  await prisma.badgeDefinition.deleteMany({ where: { id: { in: definitionIds } } });
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.class.deleteMany({ where: { id: { in: classIds } } });
  await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("HF-04 class-to-course association", () => {
  it("reproduces the missing-course defect and exposes it only after association", async () => {
    const course = await makeCourse(`6DEFECT-${suffix}`, "Defect Reproduction Course");
    const legacy = await prisma.class.create({
      data: {
        ownerUserId: faculty.id,
        courseCode: course.code,
        title: "Defect Legacy Class",
        section: "D1",
        term: "First Semester",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    classIds.push(legacy.id);

    const before = await listEligibleCourseOptions(faculty);
    expect(before.map((option) => option.id)).not.toContain(course.id);
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(false);

    await editClass(faculty, legacy.id, {
      classCode: "DEFECT-1",
      courseId: course.id,
      courseCode: course.code,
      title: "Defect Legacy Class",
      section: "D1",
      term: "First Semester",
      academicYear: "2026-2027",
      description: "",
    });

    const after = await listEligibleCourseOptions(faculty);
    expect(after.map((option) => option.id)).toContain(course.id);
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(true);
  });

  it("links a new class to the authoritative centralized course", async () => {
    const course = await makeCourse(`6ETHACKING-${suffix}`, "Ethical Hacking");
    const item = await makeClass(faculty, course.id, {
      title: "ETHICAL HACKING SEM 1ST 2026",
      section: "A",
    });
    const stored = await prisma.class.findUniqueOrThrow({ where: { id: item.id } });
    expect(stored.courseId).toBe(course.id);
    expect(stored.courseCode).toBe(course.code);
    expect(stored.title).toBe("Ethical Hacking");

    const eligible = await listEligibleCourseOptions(faculty);
    expect(eligible.map((option) => option.id)).toContain(course.id);
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(true);
    expect(await isCourseEligibleForActor(otherFaculty, course.id)).toBe(false);
  });

  it("keeps one course when multiple sections and periods reference it", async () => {
    const course = await makeCourse(`6SHARED-${suffix}`, "Shared Course");
    const first = await makeClass(faculty, course.id, { section: "A", term: "First Semester" });
    const second = await makeClass(faculty, course.id, { section: "B", term: "Second Semester" });
    const storedFirst = await prisma.class.findUniqueOrThrow({ where: { id: first.id } });
    const storedSecond = await prisma.class.findUniqueOrThrow({ where: { id: second.id } });
    expect(storedFirst.courseId).toBe(course.id);
    expect(storedSecond.courseId).toBe(course.id);
    expect(await prisma.course.count({ where: { normalizedCode: course.normalizedCode } })).toBe(1);

    const eligible = await listEligibleCourseOptions(faculty);
    expect(eligible.filter((option) => option.id === course.id)).toHaveLength(1);
  });

  it("keeps course eligibility through archive and while another class remains after delete", async () => {
    const course = await makeCourse(`6LIFE-${suffix}`, "Lifecycle Course");
    const first = await makeClass(faculty, course.id, { section: "A" });
    const second = await makeClass(faculty, course.id, { section: "B" });

    await setClassStatus(faculty, first.id, "ARCHIVED");
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(true);

    await deleteClass(faculty, second.id);
    expect(await prisma.course.findUnique({ where: { id: course.id } })).not.toBeNull();
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(true);

    await deleteClass(faculty, first.id);
    expect(await isCourseEligibleForActor(faculty, course.id)).toBe(false);
    expect(await prisma.course.findUnique({ where: { id: course.id } })).not.toBeNull();
  });

  it("prevents faculty from unmapping a mapped class while allowing controlled admin correction", async () => {
    const course = await makeCourse(`6LOCK-${suffix}`, "Locked Course");
    const item = await makeClass(faculty, course.id);

    await expect(
      editClass(faculty, item.id, {
        classCode: item.classCode ?? "LOCKED-1",
        courseId: "",
        courseCode: course.code,
        title: "Locked Class",
        section: "A",
        term: "First Semester",
        academicYear: "2026-2027",
        description: "",
      }),
    ).rejects.toThrow("must keep its centralized course association");
    await expect(mapClassToCourse(faculty, item.id, null)).rejects.toBeInstanceOf(
      AuthorizationError,
    );

    const unmapped = await mapClassToCourse(admin, item.id, null);
    expect(unmapped.courseId).toBeNull();
    expect(await prisma.course.findUnique({ where: { id: course.id } })).not.toBeNull();
  });

  it("allows faculty to map an unmapped legacy class through class settings", async () => {
    const course = await makeCourse(`6LEGACY-MAP-${suffix}`, "Legacy Mapping Course");
    const legacy = await prisma.class.create({
      data: {
        ownerUserId: faculty.id,
        courseCode: `LEGACY-${suffix}`,
        title: "Legacy Mapping Class",
        section: "LM",
        term: "First Semester",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    classIds.push(legacy.id);

    const mapped = await mapClassToCourse(faculty, legacy.id, course.id);
    expect(mapped.courseId).toBe(course.id);
    expect(mapped.courseCode).toBe(course.code);
  });

  it("accepts an authorized proposal and rejects unauthorized or invalid course ids", async () => {
    const course = await makeCourse(`6PROPOSE-${suffix}`, "Proposal Course");
    await makeClass(faculty, course.id);
    const input = {
      courseId: course.id,
      name: `HF-04 Proposal ${suffix}`,
      description: "A valid faculty badge proposal description.",
      competencies: "Applied security testing",
      assessmentCriteria: "Complete the assessment rubric.",
      issuingInstitution: "Holy Angel University — School of Computing",
    };
    const created = await createBadgeDefinition(faculty, input, image);
    definitionIds.push(created.definition.id);
    expect(created.definition.courseId).toBe(course.id);

    await expect(createBadgeDefinition(otherFaculty, input, image)).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    await expect(
      createBadgeDefinition(faculty, { ...input, courseId: "missing-course-id" }, image),
    ).rejects.toThrow("centralized catalog");
  });

  it("applies only unique authoritative legacy code mappings", async () => {
    const course = await makeCourse(`6LEGACY-${suffix}`, "Legacy Course");
    const legacy = await prisma.class.create({
      data: {
        ownerUserId: faculty.id,
        courseCode: course.code,
        title: "Legacy Unmapped Class",
        section: "L1",
        term: "First Semester",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    classIds.push(legacy.id);

    const titleA = await makeCourse(`6AMB-A-${suffix}`, `Ambiguous Title ${suffix}`);
    const titleB = await makeCourse(`6AMB-B-${suffix}`, `Ambiguous Title ${suffix}`);
    expect(titleA.id).not.toBe(titleB.id);
    const ambiguous = await prisma.class.create({
      data: {
        ownerUserId: faculty.id,
        courseCode: `UNKNOWN-${suffix}`,
        title: `Ambiguous Title ${suffix}`,
        section: "L2",
        term: "First Semester",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    classIds.push(ambiguous.id);

    const report = await getLegacyCourseMappingReport(admin);
    const unique = report.suggestions.find((item) => item.classId === legacy.id);
    expect(unique).toMatchObject({ status: "UNIQUE_CODE_MATCH", proposedCourseId: course.id });
    const ambiguousSuggestion = report.suggestions.find((item) => item.classId === ambiguous.id);
    expect(ambiguousSuggestion).toMatchObject({ status: "AMBIGUOUS", proposedCourseId: null });

    const result = await applyLegacyCourseMapping(admin, report);
    expect(result.classIds).toContain(legacy.id);
    expect(result.classIds).not.toContain(ambiguous.id);
    const storedLegacy = await prisma.class.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(storedLegacy.courseId).toBe(course.id);
    expect(storedLegacy.title).toBe("Legacy Course");
    const storedAmbiguous = await prisma.class.findUniqueOrThrow({ where: { id: ambiguous.id } });
    expect(storedAmbiguous.courseId).toBeNull();
  });
});
