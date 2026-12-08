import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AuthorizationError } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  createAcademicTerm,
  createAcademicYear,
  deleteAcademicYear,
  setAcademicYearAvailability,
} from "./academic-catalog-service";
import {
  deleteAcademicPeriod,
  setCurrentAcademicPeriod,
  updateAcademicPeriodStatus,
} from "./academic-period-service";
import { createClass, editClass } from "@/modules/classes/services/class-service";

const prefix = "hf03-integration-";

type Fixture = {
  admin: Actor;
  faculty: Actor;
  courseId: string;
  semestralId: string;
  trimestralId: string;
  semestralTermIds: Record<string, string>;
  trimestralTermIds: Record<string, string>;
};

let fixture: Fixture;
let createdYearIds: string[] = [];
let createdTermIds: string[] = [];

function uniqueId(label: string) {
  return `${prefix}${label}-${crypto.randomUUID()}`;
}

async function createUser(label: string, role: "ADMIN" | "FACULTY") {
  const id = uniqueId(label);
  const email = `${id}@example.test`;
  await prisma.user.create({
    data: {
      id,
      name: `HF-03 ${label}`,
      email,
      normalizedEmail: email,
      passwordHash: "not-used",
      role,
      status: "ACTIVE",
    },
  });
  return { id, name: `HF-03 ${label}`, email, role } satisfies Actor;
}

async function createFixture(): Promise<Fixture> {
  const admin = await createUser("admin", "ADMIN");
  const faculty = await createUser("faculty", "FACULTY");
  const semestral = await prisma.academicCalendar.findUniqueOrThrow({
    where: { code: "SEMESTRAL" },
    include: { terms: true },
  });
  const trimestral = await prisma.academicCalendar.findUniqueOrThrow({
    where: { code: "TRIMESTRAL" },
    include: { terms: true },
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
    admin,
    faculty,
    courseId: course.id,
    semestralId: semestral.id,
    trimestralId: trimestral.id,
    semestralTermIds: Object.fromEntries(semestral.terms.map((term) => [term.name, term.id])),
    trimestralTermIds: Object.fromEntries(trimestral.terms.map((term) => [term.name, term.id])),
  };
}

async function removeFixture() {
  const userIds = [fixture.admin.id, fixture.faculty.id];
  await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.class.deleteMany({ where: { ownerUserId: fixture.faculty.id } });
  await prisma.course.deleteMany({ where: { id: fixture.courseId } });
  await prisma.academicCalendar.updateMany({ data: { currentPeriodId: null } });
  if (createdYearIds.length) {
    await prisma.academicPeriod.deleteMany({ where: { academicYearId: { in: createdYearIds } } });
    await prisma.academicYear.deleteMany({ where: { id: { in: createdYearIds } } });
  }
  if (createdTermIds.length) {
    await prisma.academicPeriod.deleteMany({ where: { termId: { in: createdTermIds } } });
    await prisma.academicTerm.deleteMany({ where: { id: { in: createdTermIds } } });
  }
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

async function academicYear(label: string) {
  const startYear = Number(label.slice(0, 4));
  const year = await createAcademicYear(fixture.admin, { startYear });
  createdYearIds.push(year.id);
  return year;
}

function classInput(overrides: Record<string, unknown> = {}) {
  return {
    classCode: uniqueId("class"),
    courseId: fixture.courseId,
    courseCode: "2019",
    title: "6IMAN",
    section: "CS201",
    description: "",
    ...overrides,
  };
}

beforeEach(async () => {
  createdYearIds = [];
  createdTermIds = [];
  fixture = await createFixture();
});

afterEach(async () => {
  if (fixture) await removeFixture();
});

describe("HF-03 academic catalog integration", () => {
  it("restricts academic catalog mutations to Administrators", async () => {
    await expect(createAcademicYear(fixture.faculty, { startYear: 2401 })).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    await expect(
      createAcademicTerm(fixture.faculty, {
        calendarId: fixture.semestralId,
        name: "Faculty Term",
        sequence: 9,
        available: true,
      }),
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("creates an academic year with periods and rejects duplicates", async () => {
    const year = await academicYear("2402-2403");
    const termCount = await prisma.academicTerm.count();
    expect(await prisma.academicPeriod.count({ where: { academicYearId: year.id } })).toBe(
      termCount,
    );
    await expect(createAcademicYear(fixture.admin, { startYear: 2402 })).rejects.toThrow(
      "already exists",
    );
  });

  it("creates a new term and prepares periods for every academic year", async () => {
    const year = await academicYear("2403-2404");
    const term = await createAcademicTerm(fixture.admin, {
      calendarId: fixture.semestralId,
      name: `Special Semester ${crypto.randomUUID()}`,
      sequence: 8,
      available: true,
    });
    createdTermIds.push(term.id);
    const yearCount = await prisma.academicYear.count();
    expect(await prisma.academicPeriod.count({ where: { termId: term.id } })).toBe(yearCount);
    expect(
      await prisma.academicPeriod.count({
        where: { academicYearId: year.id, termId: term.id },
      }),
    ).toBe(1);
  });

  it("stores a valid trimestral period on a class and preserves it on unrelated edits", async () => {
    const year = await academicYear("2404-2405");
    const created = await createClass(
      fixture.faculty,
      classInput({
        academicPeriodMode: "period",
        academicYearId: year.id,
        academicCalendarId: fixture.trimestralId,
        academicTermId: fixture.trimestralTermIds["1st Trimester"],
      }),
    );
    const stored = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.academicPeriodId).not.toBeNull();
    expect(stored.academicYear).toBe("2404-2405");
    expect(stored.term).toBe("1st Trimester");

    await editClass(
      fixture.faculty,
      created.id,
      classInput({
        title: "6IMAN Updated",
        academicPeriodMode: "period",
        academicYearId: year.id,
        academicCalendarId: fixture.trimestralId,
        academicTermId: fixture.trimestralTermIds["3rd Trimester"],
      }),
    );
    const updated = await prisma.class.findUniqueOrThrow({ where: { id: created.id } });
    expect(updated.title).toBe("6IMAN");
    expect(updated.term).toBe("3rd Trimester");
    expect(updated.academicPeriodId).not.toBe(stored.academicPeriodId);
  });

  it("rejects incompatible calendar and term combinations", async () => {
    const year = await academicYear("2405-2406");
    await expect(
      createClass(
        fixture.faculty,
        classInput({
          academicPeriodMode: "period",
          academicYearId: year.id,
          academicCalendarId: fixture.semestralId,
          academicTermId: fixture.trimestralTermIds["1st Trimester"],
        }),
      ),
    ).rejects.toThrow("belongs to the chosen academic calendar");
  });

  it("maintains independent current periods per calendar with atomic replacement", async () => {
    const year = await academicYear("2406-2407");
    const semestralFirst = await prisma.academicPeriod.findFirstOrThrow({
      where: { academicYearId: year.id, termId: fixture.semestralTermIds["1st Semester"] },
    });
    const semestralSecond = await prisma.academicPeriod.findFirstOrThrow({
      where: { academicYearId: year.id, termId: fixture.semestralTermIds["2nd Semester"] },
    });
    const trimestralFirst = await prisma.academicPeriod.findFirstOrThrow({
      where: { academicYearId: year.id, termId: fixture.trimestralTermIds["1st Trimester"] },
    });

    await setCurrentAcademicPeriod(fixture.admin, semestralFirst.id);
    await setCurrentAcademicPeriod(fixture.admin, trimestralFirst.id);
    let calendars = await prisma.academicCalendar.findMany({
      where: { id: { in: [fixture.semestralId, fixture.trimestralId] } },
      select: { code: true, currentPeriodId: true },
    });
    expect(calendars.find((calendar) => calendar.code === "SEMESTRAL")?.currentPeriodId).toBe(
      semestralFirst.id,
    );
    expect(calendars.find((calendar) => calendar.code === "TRIMESTRAL")?.currentPeriodId).toBe(
      trimestralFirst.id,
    );

    await setCurrentAcademicPeriod(fixture.admin, semestralSecond.id);
    calendars = await prisma.academicCalendar.findMany({
      where: { id: { in: [fixture.semestralId, fixture.trimestralId] } },
      select: { code: true, currentPeriodId: true },
    });
    expect(calendars.find((calendar) => calendar.code === "SEMESTRAL")?.currentPeriodId).toBe(
      semestralSecond.id,
    );
    expect(calendars.find((calendar) => calendar.code === "TRIMESTRAL")?.currentPeriodId).toBe(
      trimestralFirst.id,
    );
  });

  it("preserves unresolved legacy values and allows explicit resolution on edit", async () => {
    const legacy = await prisma.class.create({
      data: {
        ownerUserId: fixture.faculty.id,
        courseCode: "2019",
        title: "Legacy 6IMAN",
        section: "CS201",
        term: "First",
        academicYear: "2026-2027",
        status: "ACTIVE",
      },
    });
    await editClass(fixture.faculty, legacy.id, classInput({ title: "Legacy Updated" }));
    let stored = await prisma.class.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(stored.academicPeriodId).toBeNull();
    expect(stored.term).toBe("First");
    expect(stored.academicYear).toBe("2026-2027");

    const year = await prisma.academicYear.findUniqueOrThrow({
      where: { label: "2026-2027" },
    });
    await editClass(
      fixture.faculty,
      legacy.id,
      classInput({
        academicPeriodMode: "period",
        academicYearId: year.id,
        academicCalendarId: fixture.semestralId,
        academicTermId: fixture.semestralTermIds["1st Semester"],
      }),
    );
    stored = await prisma.class.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(stored.academicPeriodId).not.toBeNull();
    expect(stored.term).toBe("1st Semester");
  });

  it("blocks destructive changes that would invalidate class references", async () => {
    const year = await academicYear("2407-2408");
    const period = await prisma.academicPeriod.findFirstOrThrow({
      where: { academicYearId: year.id, termId: fixture.semestralTermIds["1st Semester"] },
    });
    const created = await createClass(
      fixture.faculty,
      classInput({
        academicPeriodMode: "period",
        academicYearId: year.id,
        academicCalendarId: fixture.semestralId,
        academicTermId: fixture.semestralTermIds["1st Semester"],
      }),
    );
    await setCurrentAcademicPeriod(fixture.admin, period.id);

    await expect(deleteAcademicPeriod(fixture.admin, period.id)).rejects.toThrow(
      "referenced by existing classes",
    );
    await expect(updateAcademicPeriodStatus(fixture.admin, period.id, "CLOSED")).rejects.toThrow(
      "current period",
    );
    await expect(deleteAcademicYear(fixture.admin, year.id)).rejects.toThrow(
      "referenced by existing classes",
    );
    await expect(setAcademicYearAvailability(fixture.admin, year.id, false)).resolves.toMatchObject(
      { available: false },
    );

    await prisma.class.delete({ where: { id: created.id } });
    await expect(deleteAcademicYear(fixture.admin, year.id)).rejects.toThrow(
      "current period designation",
    );
  });
});
