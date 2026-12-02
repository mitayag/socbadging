import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DirectIssueActionState } from "@/modules/issuance/services/direct-issuance-service";

import { DirectIssueBadgeSection } from "./direct-issue-badge-section";

const action = vi.fn();

function students(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `student-${index + 1}`,
    studentNumber: `2026-${String(index + 1).padStart(4, "0")}`,
    displayName: `Student ${String(index + 1).padStart(2, "0")}`,
    firstName: "Student",
    lastName: String(index + 1).padStart(2, "0"),
    enrollmentStatus: "ACTIVE" as const,
    issuances: [],
  }));
}

function options(count = 10) {
  return {
    badgeOptions: [{ id: "badge-1", name: "Secure Systems", imagePath: "badges/secure.png" }],
    students: students(count),
  };
}

describe("DirectIssueBadgeSection", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    action.mockReset();
  });

  it("selects students across pages and keeps hidden selections counted", async () => {
    const user = userEvent.setup();
    action.mockResolvedValue({ status: "idle", message: "" });
    render(<DirectIssueBadgeSection action={action} classId="class-1" options={options(10)} />);

    await user.selectOptions(screen.getByLabelText("Badge Template"), "badge-1");
    await user.click(screen.getByRole("button", { name: "Select page (8)" }));
    expect(screen.getByText("8", { selector: "strong" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Select page (2)" }));
    expect(screen.getByText("10", { selector: "strong" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search students"), "Student 01");
    expect(screen.getByText("10", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Student 01/ })).toBeVisible();
  });

  it("supports filtered select-all with an explicit count", async () => {
    const user = userEvent.setup();
    action.mockResolvedValue({ status: "idle", message: "" });
    render(<DirectIssueBadgeSection action={action} classId="class-1" options={options(3)} />);
    await user.selectOptions(screen.getByLabelText("Badge Template"), "badge-1");
    await user.click(screen.getByRole("button", { name: "Select all filtered (3)" }));
    expect(screen.getByText("3", { selector: "strong" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByText("0", { selector: "strong" })).toBeInTheDocument();
  });

  it("submits selected student ids and reports the result summary", async () => {
    const user = userEvent.setup();
    const summary: DirectIssueActionState = {
      status: "summary",
      message: "Direct issuance completed successfully.",
      summary: {
        badgeTemplateId: "badge-1",
        badgeName: "Secure Systems",
        total: 1,
        issued: 1,
        duplicates: 0,
        skipped: 0,
        failed: 0,
        items: [
          {
            studentId: "student-1",
            studentNumber: "2026-0001",
            displayName: "Student 01",
            status: "issued",
            message: "Badge issued successfully.",
            issuanceId: "issuance-1",
            publicId: "public-1",
          },
        ],
      },
    };
    action.mockResolvedValue(summary);
    render(<DirectIssueBadgeSection action={action} classId="class-1" options={options(1)} />);
    await user.selectOptions(screen.getByLabelText("Badge Template"), "badge-1");
    await user.click(screen.getByLabelText("Select Student 01"));
    await user.click(screen.getByRole("button", { name: "Issue 1 Badge" }));

    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    const formData = action.mock.calls[0]?.[1] as FormData;
    expect(formData.getAll("studentIds")).toEqual(["student-1"]);
    expect(await screen.findByText("Issued: 1")).toBeInTheDocument();
  });
});
