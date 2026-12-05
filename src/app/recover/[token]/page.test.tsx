import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getStaffPasswordResetInfo: vi.fn() }));

vi.mock("@/modules/identity/services/staff-password-recovery", () => ({
  getStaffPasswordResetInfo: mocks.getStaffPasswordResetInfo,
}));
vi.mock("../actions", () => ({ resetStaffPasswordAction: vi.fn() }));

import StaffRecoveryResetPage from "./page";

async function renderPage(token: string, query: Record<string, string> = {}) {
  render(
    await StaffRecoveryResetPage({
      params: Promise.resolve({ token }),
      searchParams: Promise.resolve(query),
    }),
  );
}

describe("StaffRecoveryResetPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the new-password form for a valid token", async () => {
    mocks.getStaffPasswordResetInfo.mockResolvedValue({ firstName: "Recovery" });

    await renderPage("valid-token");

    expect(screen.getByRole("heading", { name: "Reset Staff Password" })).toBeInTheDocument();
    expect(screen.getByText(/Hello Recovery/)).toBeInTheDocument();
    expect(screen.getByLabelText("New Password")).toHaveAttribute("minlength", "14");
  });

  it("shows an invalid-link message and a way to request another link", async () => {
    mocks.getStaffPasswordResetInfo.mockResolvedValue(null);

    await renderPage("invalid-token");

    expect(
      screen.getByText("This recovery link is invalid, expired, or already used."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a new recovery link" })).toHaveAttribute(
      "href",
      "/recover",
    );
  });
});
