import { describe, expect, it } from "vitest";

import {
  ACADEMIC_YEAR_MESSAGE,
  ACADEMIC_YEAR_PATTERN,
  isValidAcademicYear,
  normalizeAcademicYear,
} from "./academic-year";

describe("academic year validation", () => {
  it.each([
    ["2026-2027", "2026-2027"],
    ["2027-2028", "2027-2028"],
    ["2026\u20132027", "2026-2027"],
    ["2026 - 2027", "2026-2027"],
    ["2026\u20142027", "2026-2027"],
    [" 2026-2027 ", "2026-2027"],
    ["2026 \u2013 2027", "2026-2027"],
  ])("accepts and normalizes %j", (input, expected) => {
    expect(normalizeAcademicYear(input)).toBe(expected);
    expect(isValidAcademicYear(input)).toBe(true);
  });

  it.each([
    "2026-2028",
    "2027-2026",
    "2026",
    "26-27",
    "ABCD-EFGH",
    "",
    "   ",
    "2026/2027",
    "2026-2027-2028",
    "2026-2027 2028",
    "2026\u20132028",
  ])("rejects %j", (input) => {
    expect(normalizeAcademicYear(input)).toBeNull();
    expect(isValidAcademicYear(input)).toBe(false);
  });

  it("exposes an HTML pattern that matches the accepted input shapes", () => {
    const pattern = new RegExp(ACADEMIC_YEAR_PATTERN);
    expect(pattern.test("2026-2027")).toBe(true);
    expect(pattern.test("2026\u20132027")).toBe(true);
    expect(pattern.test("2026 - 2027")).toBe(true);
    expect(pattern.test("2026\u20142027")).toBe(true);
    expect(pattern.test("2026-2028")).toBe(true);
    expect(pattern.test("Not a year")).toBe(false);
  });

  it("does not rely on a double-escaped literal backslash pattern", () => {
    expect(ACADEMIC_YEAR_PATTERN).not.toContain("\\\\");
    expect(new RegExp(ACADEMIC_YEAR_PATTERN).test("2026-2027")).toBe(true);
    expect(new RegExp("\\\\d{4}-\\\\d{4}").test("2026-2027")).toBe(false);
  });

  it("provides the operator-facing validation message", () => {
    expect(ACADEMIC_YEAR_MESSAGE).toBe(
      "Enter two consecutive four-digit years, such as 2026-2027.",
    );
  });
});
