import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FacultyDelegationFields } from "./faculty-delegation-fields";

const roles = [
  {
    id: "role-one",
    name: "Account Support",
    slug: "account-support",
    isProtected: false,
    permissions: [{ permission: "faculty.password.reset" }],
  },
  {
    id: "role-two",
    name: "Badge Approver",
    slug: "badge-approver",
    isProtected: false,
    permissions: [
      { permission: "badge.proposal.review" },
      { permission: "badge.proposal.approve" },
      { permission: "badge.proposal.reject" },
    ],
  },
  {
    id: "role-admin",
    name: "Administrator",
    slug: "administrator",
    isProtected: true,
    permissions: [],
  },
];

const classes = [
  {
    id: "class-one",
    courseCode: "SOC 101",
    title: "Foundations",
    section: "A",
    academicYear: "2026-2027",
  },
];
const courses = [{ id: "course-one", code: "SOC 101", title: "Foundations", status: "ACTIVE" }];
const departments = [
  { id: "dept-one", name: "School of Computing", code: "SOC", status: "ACTIVE" },
];

describe("FacultyDelegationFields", () => {
  it("renders actual role names with dynamic permission counts and hides protected roles", () => {
    render(
      <FacultyDelegationFields
        classes={classes}
        courses={courses}
        departments={departments}
        roles={roles}
        showDepartment
      />,
    );

    expect(screen.getByText("Account Support")).toBeInTheDocument();
    expect(screen.getByText("1 permission")).toBeInTheDocument();
    expect(screen.getByText("Badge Approver")).toBeInTheDocument();
    expect(screen.getByText("3 permissions")).toBeInTheDocument();
    expect(screen.queryByText("Administrator")).not.toBeInTheDocument();
  });

  it("shows only the conditional scope inputs applicable to the selected scope", async () => {
    const user = userEvent.setup();
    render(
      <FacultyDelegationFields
        classes={classes}
        courses={courses}
        departments={departments}
        roles={roles}
        showDepartment
      />,
    );

    expect(screen.queryByLabelText("Course")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Class")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Department")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Delegation Scope"), "COURSE");
    expect(screen.getByLabelText("Course")).toBeInTheDocument();
    expect(screen.queryByLabelText("Class")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Delegation Scope"), "CLASS");
    expect(screen.getByLabelText("Class")).toBeInTheDocument();
    expect(screen.queryByLabelText("Course")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Delegation Scope"), "DEPARTMENT");
    expect(screen.getByLabelText("Department")).toBeInTheDocument();
  });
});
