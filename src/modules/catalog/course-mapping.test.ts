import { describe, expect, it } from "vitest";

import {
  buildCourseMappingReport,
  normalizeCourseMappingKey,
  type CourseMappingClass,
  type CourseMappingCourse,
} from "./course-mapping";

const courses: CourseMappingCourse[] = [
  {
    id: "course-eth",
    code: "6ETHACKING",
    normalizedCode: "6ETHACKING",
    title: "Ethical Hacking",
    status: "ACTIVE",
  },
  {
    id: "course-iot",
    code: "6IOTSEC",
    normalizedCode: "6IOTSEC",
    title: "IoT Security",
    status: "ACTIVE",
  },
  {
    id: "course-dup-a",
    code: "DUP-101",
    normalizedCode: "DUP-101",
    title: "Duplicate A",
    status: "ACTIVE",
  },
  {
    id: "course-dup-b",
    code: "DUP-101",
    normalizedCode: "DUP-101",
    title: "Duplicate B",
    status: "ACTIVE",
  },
  {
    id: "course-title",
    code: "TITLE-1",
    normalizedCode: "TITLE-1",
    title: "Shared Title",
    status: "ACTIVE",
  },
];

function classRow(overrides: Partial<CourseMappingClass>): CourseMappingClass {
  return {
    id: "class-1",
    courseId: null,
    courseCode: "6ETHACKING",
    title: "Ethical Hacking SEM 1ST 2026",
    deletedAt: null,
    ...overrides,
  };
}

describe("legacy course mapping", () => {
  it("normalizes whitespace and casing", () => {
    expect(normalizeCourseMappingKey("  6ethacking   ")).toBe("6ETHACKING");
    expect(normalizeCourseMappingKey("6ethical   hacking")).toBe("6ETHICAL HACKING");
  });

  it("maps only a unique authoritative course-code match automatically", () => {
    const report = buildCourseMappingReport({
      classes: [classRow({ id: "class-eth" })],
      courses,
    });
    expect(report.totals.uniqueCodeMatches).toBe(1);
    expect(report.suggestions[0]).toMatchObject({
      status: "UNIQUE_CODE_MATCH",
      confidence: "HIGH",
      proposedCourseId: "course-eth",
    });
  });

  it("preserves ambiguous code matches for review", () => {
    const report = buildCourseMappingReport({
      classes: [classRow({ id: "class-dup", courseCode: "DUP-101" })],
      courses,
    });
    expect(report.totals.ambiguous).toBe(1);
    expect(report.suggestions[0]).toMatchObject({
      status: "AMBIGUOUS",
      confidence: "NONE",
      proposedCourseId: null,
    });
  });

  it("reports a unique title-only match at medium confidence without auto-applying", () => {
    const report = buildCourseMappingReport({
      classes: [
        classRow({
          id: "class-title",
          courseCode: "UNKNOWN",
          title: "Shared Title",
        }),
      ],
      courses,
    });
    expect(report.totals.uniqueTitleMatches).toBe(1);
    expect(report.suggestions[0]).toMatchObject({
      status: "UNIQUE_TITLE_MATCH",
      confidence: "MEDIUM",
      proposedCourseId: "course-title",
    });
  });

  it("reports unmapped and already mapped classes", () => {
    const report = buildCourseMappingReport({
      classes: [
        classRow({ id: "class-unmapped", courseCode: "NOPE-999", title: "No Match" }),
        classRow({
          id: "class-mapped",
          courseId: "course-eth",
          courseCode: "6ETHACKING",
        }),
        classRow({
          id: "class-invalid",
          courseId: "course-missing",
          courseCode: "MISSING",
        }),
      ],
      courses,
    });
    expect(report.totals.unmapped).toBe(1);
    expect(report.totals.alreadyMapped).toBe(1);
    expect(report.totals.invalid).toBe(1);
    expect(report.suggestions.map((item) => item.status)).toEqual([
      "UNMAPPED",
      "ALREADY_MAPPED",
      "INVALID_ASSOCIATION",
    ]);
  });

  it("counts deleted classes without changing their association", () => {
    const report = buildCourseMappingReport({
      classes: [classRow({ id: "class-deleted", deletedAt: new Date("2026-12-08") })],
      courses,
    });
    expect(report.totals.deletedClasses).toBe(1);
  });
});
