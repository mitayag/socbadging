import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmDialogButton } from "./confirm-dialog-button";

describe("ConfirmDialogButton", () => {
  afterEach(cleanup);

  it("gives each dialog a unique accessible name and description", () => {
    render(
      <>
        <ConfirmDialogButton
          action={vi.fn()}
          confirmLabel="Archive"
          description="Archive this record."
          title="Archive record?"
          triggerLabel="Archive"
        />
        <ConfirmDialogButton
          action={vi.fn()}
          confirmLabel="Delete"
          description="Delete this record."
          title="Delete record?"
          triggerLabel="Delete"
        />
      </>,
    );

    const dialogs = Array.from(document.querySelectorAll("dialog"));
    expect(dialogs).toHaveLength(2);
    const labelledBy = dialogs.map((dialog) => dialog.getAttribute("aria-labelledby"));
    const describedBy = dialogs.map((dialog) => dialog.getAttribute("aria-describedby"));
    expect(new Set(labelledBy).size).toBe(2);
    expect(new Set(describedBy).size).toBe(2);
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });
});
