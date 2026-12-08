import { describe, expect, it } from "vitest";

import {
  CANONICAL_ACADEMIC_CALENDARS,
  findCanonicalTerm,
  normalizeTermLabel,
  resolveLegacyAcademicTerm,
} from "./academic-calendar-shared";

describe("academic calendar definitions", () => {
  it("defines distinct semestral and trimestral calendars", () => {
    expect(CANONICAL_ACADEMIC_CALENDARS.map((calendar) => calendar.code)).toEqual([
      "SEMESTRAL",
      "TRIMESTRAL",
    ]);
    expect(CANONICAL_ACADEMIC_CALENDARS[0]!.terms.map((term) => term.name)).toEqual([
      "1st Semester",
      "2nd Semester",
      "Summer / Midyear",
    ]);
    expect(CANONICAL_ACADEMIC_CALENDARS[1]!.terms.map((term) => term.name)).toEqual([
      "1st Trimester",
      "2nd Trimester",
      "3rd Trimester",
    ]);
    expect(
      CANONICAL_ACADEMIC_CALENDARS[0]!.terms.find((term) => term.name === "Summer / Midyear")
        ?.available,
    ).toBe(false);
  });

  it.each([
    ["First Semester", "SEMESTRAL", "1st Semester"],
    ["1ST SEMESTER", "SEMESTRAL", "1st Semester"],
    ["1st Sem", "SEMESTRAL", "1st Semester"],
    ["Second Semester", "SEMESTRAL", "2nd Semester"],
    ["2ND SEM", "SEMESTRAL", "2nd Semester"],
    ["Summer", "SEMESTRAL", "Summer / Midyear"],
    ["Midyear", "SEMESTRAL", "Summer / Midyear"],
    ["First Trimester", "TRIMESTRAL", "1st Trimester"],
    ["1ST TRIMESTER", "TRIMESTRAL", "1st Trimester"],
    ["2nd Trim", "TRIMESTRAL", "2nd Trimester"],
    ["Third Trimester", "TRIMESTRAL", "3rd Trimester"],
    ["3RD TRIM", "TRIMESTRAL", "3rd Trimester"],
  ])("maps unambiguous legacy label %j", (label, calendarCode, termName) => {
    expect(resolveLegacyAcademicTerm(label)).toEqual({ calendarCode, termName });
  });

  it.each(["First", "Automated", "Controlled Acceptance", "STAGEH", ""])(
    "leaves ambiguous legacy label %j unresolved",
    (label) => {
      expect(resolveLegacyAcademicTerm(label)).toBeNull();
    },
  );

  it("normalizes separators and whitespace without mapping semantics", () => {
    expect(normalizeTermLabel("  1st   semester ")).toBe("1ST SEMESTER");
    expect(normalizeTermLabel("1st-Semester")).toBe("1ST SEMESTER");
    expect(resolveLegacyAcademicTerm("1st-Semester")).toEqual({
      calendarCode: "SEMESTRAL",
      termName: "1st Semester",
    });
  });

  it("looks up a canonical term by calendar", () => {
    expect(findCanonicalTerm("TRIMESTRAL", "3rd Trimester")?.sequence).toBe(3);
    expect(findCanonicalTerm("SEMESTRAL", "3rd Trimester")).toBeNull();
  });
});
