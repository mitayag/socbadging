import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ClassRowActions, type ClassRowActionsProps } from "./class-row-actions";

const periodOptions = {
  years: [{ id: "year-2026", label: "2026-2027", available: true, startYear: 2026, endYear: 2027 }],
  calendars: [
    {
      id: "calendar-semestral",
      code: "SEMESTRAL",
      name: "Semestral",
      available: true,
      currentPeriod: null,
    },
    {
      id: "calendar-trimestral",
      code: "TRIMESTRAL",
      name: "Trimestral",
      available: true,
      currentPeriod: null,
    },
  ],
  terms: [
    {
      id: "term-semestral-1",
      calendarId: "calendar-semestral",
      name: "1st Semester",
      sequence: 1,
      available: true,
    },
    {
      id: "term-trimestral-1",
      calendarId: "calendar-trimestral",
      name: "1st Trimester",
      sequence: 1,
      available: true,
    },
  ],
};

const classItem: ClassRowActionsProps["classItem"] = {
  id: "class-2019",
  courseId: null,
  courseCode: "2019",
  title: "6IMAN",
  section: "CS201",
  term: "1st Semester",
  academicYear: "2026-2027",
  academicPeriod: {
    id: "period-2026-1",
    academicYearId: "year-2026",
    academicCalendarId: "calendar-semestral",
    academicTermId: "term-semestral-1",
  },
  description: null,
  status: "ACTIVE" as const,
  issuanceCount: 0,
};

function renderActions(item = classItem) {
  return render(
    <ClassRowActions
      actions={{ edit: vi.fn(), archive: vi.fn(), delete: vi.fn() }}
      canManage
      classItem={item}
      courseOptions={[]}
      periodOptions={periodOptions}
    />,
  );
}

describe("ClassRowActions edit dialog", () => {
  it("preselects the authoritative academic calendar, year and term", () => {
    renderActions();

    expect(screen.getByLabelText("Academic Calendar")).toHaveValue("calendar-semestral");
    expect(screen.getByLabelText("Academic Year")).toHaveValue("year-2026");
    expect(screen.getByLabelText("Academic Term")).toHaveValue("term-semestral-1");
    expect(screen.queryByLabelText("Keep the existing legacy academic period")).toBeNull();
  });

  it("keeps unrelated class information visible", () => {
    renderActions();

    expect(screen.getByLabelText("Course Code")).toHaveValue("2019");
    expect(screen.getByLabelText("Class Title")).toHaveValue("6IMAN");
    expect(screen.getByLabelText("Section")).toHaveValue("CS201");
  });

  it("locks the course association for an already mapped class", () => {
    renderActions({ ...classItem, courseId: "course-1" });

    expect(screen.getByLabelText("Associated Course")).toBeDisabled();
    expect(screen.getByLabelText("Course Code")).toHaveAttribute("readonly");
  });

  it("preserves an unresolved legacy period by default", () => {
    renderActions({ ...classItem, academicPeriod: null, term: "First", academicYear: "2026-2027" });

    expect(screen.getByText("Legacy period: First · 2026-2027")).toBeInTheDocument();
    expect(screen.getByLabelText("Keep the existing legacy academic period")).toBeChecked();
    expect(screen.getByLabelText("Academic Calendar")).toBeDisabled();
  });
});
