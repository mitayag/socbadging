import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ACADEMIC_YEAR_MESSAGE } from "@/modules/classes/academic-year";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { createClass, deleteClass, editClass } from "./class-service";

const prefix = "hf02-integration-";

type Fixture = { faculty: Actor; courseId: string };

let fixture: Fixture;

function uniqueId(label: string) {
  return `${prefix}${label}-${crypto.randomUUID()}`;
}

async function createFixture(): Promise<Fixture> {
  const facultyId = uniqueId("faculty");
  const facultyEmail = `${facultyId}@example.test`;
  await prisma.user.create({
    data: {
      id: facultyId,
      name: "HF-02 Faculty",
      email: facultyEmail,
      normalizedEmail: facultyEmail,
      passwordHash: "not-used",
      role: "FACULTY",
      status: "ACTIVE",
    },
  });
  const course = await prisma.course.create({
    data: {
      id: uniqueId("course"),
      code: "2019",
      normalizedCode: uniqueId("2019"),
      title: "6IMAN",
      status: "ACTIVE",
    },
  });
  return {
    faculty: { id: facultyId, name: "HF-02 Faculty", email: facultyEmail, role: "FACULTY" },
    courseId: course.id,
  };
}

async function removeFixture() {
  await prisma.auditLog.deleteMany({ where: { actorUserId: fixture.faculty.id } });
  await prisma.class.deleteMany({ where: { ownerUserId: fixture.faculty.id } });
  await prisma.course.deleteMany({ where: { id: fixture.courseId } });
  await prisma.user.deleteMany({ where: { id: fixture.faculty.id } });
}

function classInput(
  academicYear: string,
  overrides: Partial<{ title: string; term: string; classCode: string }> = {},
) {
  return {
    classCode: overrides.classCode ?? uniqueId("class"),
    courseId: fixture.courseId,
    courseCode: "2019",
    title: overrides.title ?? "6IMAN",
    section: "CS201",
    term: overrides.term ?? "First Semester",
    academicYear,
    description: "",
  };
}

async function ensureAcademicYear(label: string) {
  const startYear = Number(label.slice(0, 4));
  const endYear = Number(label.slice(5));
  const year = await prisma.academicYear.upsert({
    where: { label },
    create: { label, startYear, endYear, available: true },
    update: {},
  });
  const terms = await prisma.academicTerm.findMany({ select: { id: true } });
  for (const term of terms) {
    await prisma.academicPeriod.upsert({
      where: {
        academicYearId_termId: { academicYearId: year.id, termId: term.id },
      },
      create: { academicYearId: year.id, termId: term.id, status: "OPEN" },
      update: {},
    });
  }
}

beforeEach(async () => {
  fixture = await createFixture();
});

afterEach(async () => {
  if (fixture) await removeFixture();
});

describe("HF-02 academic year integration", () => {
  it.each([
    ["2026-2027", "2026-2027"],
    ["2027-2028", "2027-2028"],
    ["2026\u20132027", "2026-2027"],
    ["2026 - 2027", "2026-2027"],
    ["2026\u20142027", "2026-2027"],
  ])("creates a class from %j and stores the canonical %j", async (input, expected) => {
    await ensureAcademicYear(expected);
    const created = await createClass(fixture.faculty, classInput(input));
    const stored = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    expect(stored.academicYear).toBe(expected);
  });

  it.each(["2026-2028", "2027-2026", "2026", "26-27", "ABCD-EFGH", ""])(
    "rejects server-side bypass with the invalid academic year %j",
    async (academicYear) => {
      await expect(createClass(fixture.faculty, classInput(academicYear))).rejects.toThrow(
        ACADEMIC_YEAR_MESSAGE,
      );
      expect(await prisma.class.count({ where: { ownerUserId: fixture.faculty.id } })).toBe(0);
    },
  );

  it("edits unrelated class information while saving a valid academic year", async () => {
    const created = await createClass(fixture.faculty, classInput("2026-2027"));
    const before = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    await editClass(
      fixture.faculty,
      created.id,
      classInput("2026-2027", { title: "6IMAN Updated" }),
    );
    const after = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    expect(after.id).toBe(before.id);
    expect(after.ownerUserId).toBe(before.ownerUserId);
    expect(after.createdAt).toEqual(before.createdAt);
    expect(after.title).toBe("6IMAN");
    expect(after.term).toBe("1st Semester");
    expect(after.academicYear).toBe("2026-2027");
  });

  it("normalizes a separator variant during edit without changing identifiers", async () => {
    const created = await createClass(fixture.faculty, classInput("2026-2027"));
    const before = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    await editClass(fixture.faculty, created.id, classInput("2026\u20132027"));
    const after = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    expect(after.academicYear).toBe("2026-2027");
    expect(after.id).toBe(before.id);
    expect(after.courseCode).toBe(before.courseCode);
  });

  it("keeps the stored record unchanged when an edit is rejected server-side", async () => {
    const created = await createClass(fixture.faculty, classInput("2026-2027"));
    const before = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    await expect(
      editClass(fixture.faculty, created.id, classInput("2026-2028", { title: "Should not save" })),
    ).rejects.toThrow(ACADEMIC_YEAR_MESSAGE);

    const after = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });
    expect(after).toEqual(before);
  });

  it("preserves graduate trimester terms without a semester-only restriction", async () => {
    const created = await createClass(
      fixture.faculty,
      classInput("2026-2027", { term: "1st Trimester" }),
    );
    await editClass(
      fixture.faculty,
      created.id,
      classInput("2026-2027", { term: "1st Trimester", title: "Graduate 6IMAN" }),
    );

    const stored = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.term).toBe("1st Trimester");
    expect(stored.title).toBe("6IMAN");
  });

  it("continues to reject edits to a soft-deleted class", async () => {
    const created = await createClass(fixture.faculty, classInput("2026-2027"));
    await deleteClass(fixture.faculty, created.id);
    const deleted = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    await expect(
      editClass(fixture.faculty, created.id, classInput("2026-2027", { title: "No edit" })),
    ).rejects.toThrow("Deleted classes cannot be edited.");

    const after = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });
    expect(after.title).toBe(deleted.title);
  });
});

describe("HF-05 class code and course code separation", () => {
  it("stores a scheduled class code separately from the authoritative course code and title", async () => {
    await ensureAcademicYear("2026-2027");
    const classCode = uniqueId("scheduled");
    const created = await createClass(
      fixture.faculty,
      classInput("2026-2027", {
        classCode,
        title: "must-not-be-used",
      }),
    );
    const stored = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    expect(stored.classCode).toBe(classCode);
    expect(stored.courseCode).toBe("2019");
    expect(stored.title).toBe("6IMAN");
    expect(stored.courseId).toBe(fixture.courseId);
  });

  it("prevents duplicate class codes within the same academic period", async () => {
    await ensureAcademicYear("2026-2027");
    const classCode = uniqueId("duplicate");
    await createClass(fixture.faculty, classInput("2026-2027", { classCode }));

    await expect(
      createClass(fixture.faculty, classInput("2026-2027", { classCode })),
    ).rejects.toThrow("already exists for the selected academic period");
  });

  it("edits class code and section without disconnecting the centralized course", async () => {
    await ensureAcademicYear("2026-2027");
    const created = await createClass(fixture.faculty, classInput("2026-2027"));
    const nextClassCode = uniqueId("corrected");

    await editClass(
      fixture.faculty,
      created.id,
      classInput("2026-2027", {
        classCode: nextClassCode,
        title: "ignored-title",
      }),
    );
    const stored = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });

    expect(stored.classCode).toBe(nextClassCode);
    expect(stored.courseId).toBe(fixture.courseId);
    expect(stored.courseCode).toBe("2019");
    expect(stored.title).toBe("6IMAN");
  });
});
