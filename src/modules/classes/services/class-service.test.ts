import { describe, expect, it } from "vitest";

import { ACADEMIC_YEAR_MESSAGE } from "@/modules/classes/academic-year";
import { AuthorizationError } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";

import { createClass } from "./class-service";

const admin: Actor = {
  id: "a1",
  name: "Admin",
  email: "admin@example.edu",
  role: "ADMIN",
};
const faculty: Actor = {
  id: "f1",
  name: "Faculty",
  email: "faculty@example.edu",
  role: "FACULTY",
};

function classInput(academicYear: string) {
  return {
    classCode: "2019",
    courseCode: "2019",
    title: "6IMAN",
    section: "CS201",
    term: "First Semester",
    academicYear,
    description: "",
  };
}

describe("class service authorization", () => {
  it("prevents an administrator from creating a faculty-owned class", async () => {
    await expect(createClass(admin, {})).rejects.toBeInstanceOf(AuthorizationError);
  });
});

describe("class service course association", () => {
  it("requires a centralized course for every new class", async () => {
    await expect(createClass(faculty, classInput("2026-2027"))).rejects.toThrow(
      "Select an authorized course",
    );
  });
});

describe("class service academic year validation", () => {
  it.each(["2026-2028", "2027-2026", "2026", "26-27", "ABCD-EFGH", "", "2026/2027"])(
    "rejects server-side bypass with an invalid academic year %j",
    async (academicYear) => {
      await expect(createClass(faculty, classInput(academicYear))).rejects.toThrow(
        ACADEMIC_YEAR_MESSAGE,
      );
    },
  );
});
