import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { PermissionPicker } from "./permission-picker";

const catalogue = [
  {
    group: "Departments",
    permissions: [
      { key: "department.view", label: "View departments" },
      { key: "department.manage", label: "Manage departments" },
    ],
  },
  {
    group: "Operations",
    permissions: [
      { key: "backup.manage", label: "Create, verify and restore-drill backups" },
      { key: "audit.view", label: "View audit logs" },
    ],
  },
];

describe("PermissionPicker", () => {
  it("keeps selected permissions in the submitted payload when search hides them", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PermissionPicker catalogue={catalogue} selected={["department.manage"]} />,
    );

    await user.type(screen.getByLabelText("Search permissions"), "backup");

    expect(screen.queryByLabelText("Manage departments")).not.toBeInTheDocument();
    expect(
      container.querySelector(
        'input[type="hidden"][name="permissions"][value="department.manage"]',
      ),
    ).not.toBeNull();

    await user.clear(screen.getByLabelText("Search permissions"));
    expect(screen.getByLabelText("Manage departments")).toBeChecked();
  });

  it("preserves checkbox changes across a filter round trip", async () => {
    const user = userEvent.setup();
    render(<PermissionPicker catalogue={catalogue} />);

    await user.click(screen.getByLabelText("View departments"));
    await user.type(screen.getByLabelText("Search permissions"), "audit");
    await user.clear(screen.getByLabelText("Search permissions"));

    expect(screen.getByLabelText("View departments")).toBeChecked();
    expect(screen.getByLabelText("View audit logs")).not.toBeChecked();
  });
});
