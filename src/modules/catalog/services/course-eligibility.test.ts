import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor } from "@/modules/identity/types";

const mocks = vi.hoisted(() => ({
  classFindMany: vi.fn(),
  classCount: vi.fn(),
  courseFindMany: vi.fn(),
}));

vi.mock("@/platform/db/prisma", () => ({
  prisma: {
    class: { findMany: mocks.classFindMany, count: mocks.classCount },
    course: { findMany: mocks.courseFindMany },
  },
}));

import { isCourseEligibleForActor, listEligibleCourseOptions } from "./course-service";

const admin: Actor = { id: "admin-1", name: "Admin", email: "admin@example.edu", role: "ADMIN" };
const faculty: Actor = {
  id: "faculty-1",
  name: "Faculty",
  email: "faculty@example.edu",
  role: "FACULTY",
};

const course = { id: "course-1", code: "6ETHACKING", title: "Ethical Hacking", status: "ACTIVE" };

describe("badge proposal course eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.courseFindMany.mockResolvedValue([course]);
    mocks.classFindMany.mockResolvedValue([{ courseId: "course-1" }]);
    mocks.classCount.mockResolvedValue(1);
  });

  it("returns the full active catalog to administrators", async () => {
    const result = await listEligibleCourseOptions(admin);
    expect(result).toEqual([course]);
    expect(mocks.courseFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "ACTIVE" } }),
    );
    expect(mocks.classFindMany).not.toHaveBeenCalled();
  });

  it("scopes faculty to courses linked to their non-deleted classes", async () => {
    await listEligibleCourseOptions(faculty);
    expect(mocks.classFindMany).toHaveBeenCalledWith({
      where: { ownerUserId: "faculty-1", deletedAt: null, courseId: { not: null } },
      select: { courseId: true },
    });
    expect(mocks.courseFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["course-1"] }, status: "ACTIVE" },
      }),
    );
  });

  it("does not query courses for faculty without mapped classes", async () => {
    mocks.classFindMany.mockResolvedValue([]);
    const result = await listEligibleCourseOptions(faculty);
    expect(result).toEqual([]);
    expect(mocks.courseFindMany).not.toHaveBeenCalled();
  });

  it("adds an explicitly included course even when it is not linked to a class", async () => {
    await listEligibleCourseOptions(faculty, { includeCourseId: "course-archived" });
    expect(mocks.courseFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: { in: ["course-1", "course-archived"] },
          OR: [{ status: "ACTIVE" }, { id: "course-archived" }],
        },
      }),
    );
  });

  it("treats a faculty course as eligible only while an owned class references it", async () => {
    expect(await isCourseEligibleForActor(faculty, "course-1")).toBe(true);
    mocks.classCount.mockResolvedValue(0);
    expect(await isCourseEligibleForActor(faculty, "course-2")).toBe(false);
  });

  it("always allows administrators", async () => {
    expect(await isCourseEligibleForActor(admin, "course-anything")).toBe(true);
    expect(mocks.classCount).not.toHaveBeenCalled();
  });
});
