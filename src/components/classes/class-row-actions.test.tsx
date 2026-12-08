import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ClassRowActions } from "./class-row-actions";

const classItem = {
  id: "class-2019",
  courseCode: "2019",
  title: "6IMAN",
  section: "CS201",
  term: "First Semester",
  academicYear: "2026-2027",
  description: null,
  status: "ACTIVE" as const,
  issuanceCount: 0,
};

function renderActions() {
  return render(
    <ClassRowActions
      actions={{ edit: vi.fn(), archive: vi.fn(), delete: vi.fn() }}
      canManage
      classItem={classItem}
    />,
  );
}

describe("ClassRowActions edit dialog", () => {
  it("renders an academic year pattern that accepts the reported 2026-2027 value", () => {
    renderActions();

    const input = screen.getByLabelText("Academic Year") as HTMLInputElement;
    const pattern = new RegExp(input.pattern);

    expect(input).toHaveValue("2026-2027");
    expect(input.pattern).not.toContain("\\\\");
    expect(pattern.test("2026-2027")).toBe(true);
    expect(new RegExp("\\\\d{4}-\\\\d{4}").test("2026-2027")).toBe(false);
  });

  it("keeps existing class information visible in the edit dialog", () => {
    renderActions();

    expect(screen.getByLabelText("Course Code")).toHaveValue("2019");
    expect(screen.getByLabelText("Class Title")).toHaveValue("6IMAN");
    expect(screen.getByLabelText("Section")).toHaveValue("CS201");
    expect(screen.getByLabelText("Term")).toHaveValue("First Semester");
  });
});
