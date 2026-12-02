import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import StudentLoginPage from "./page";

describe("StudentLoginPage", () => {
  afterEach(cleanup);

  it("renders the maroon student portal and student-specific actions", () => {
    const { container } = render(<StudentLoginPage />);
    expect(container.querySelector(".student-auth-page")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome, Student" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In to Student Portal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute(
      "href",
      "/student/recover",
    );
    expect(screen.getByRole("link", { name: "Staff sign-in" })).toHaveAttribute("href", "/login");
  });
});
