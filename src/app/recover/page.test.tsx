import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ requestStaffRecoveryAction: vi.fn() }));

import StaffRecoveryPage from "./page";

describe("StaffRecoveryPage", () => {
  afterEach(cleanup);

  it("renders the staff recovery form and return link", async () => {
    render(await StaffRecoveryPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "Recover Staff Access" })).toBeInTheDocument();
    expect(screen.getByLabelText("Institutional Email")).toHaveAttribute("type", "email");
    expect(screen.getByRole("button", { name: "Send Reset Email" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to staff sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("shows the non-enumerating confirmation notice", async () => {
    render(await StaffRecoveryPage({ searchParams: Promise.resolve({ notice: "sent" }) }));

    expect(
      screen.getByText(
        /If an eligible staff account matches, a password reset email has been sent/,
      ),
    ).toBeInTheDocument();
  });
});
