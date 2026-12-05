import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class MockRecoveryError extends Error {}
  return {
    MockRecoveryError,
    redirect: vi.fn((path: string) => {
      throw new Error(`REDIRECT:${path}`);
    }),
    consumeRateLimit: vi.fn(),
    request: vi.fn(),
    reset: vi.fn(),
    send: vi.fn(),
    log: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/platform/security/shared-rate-limit", () => ({
  consumeRateLimit: mocks.consumeRateLimit,
}));
vi.mock("@/modules/identity/services/staff-password-recovery", () => ({
  requestStaffPasswordRecovery: mocks.request,
  resetStaffPassword: mocks.reset,
  StaffPasswordRecoveryError: mocks.MockRecoveryError,
}));
vi.mock("@/modules/identity/services/staff-password-recovery-email", () => ({
  sendStaffPasswordResetEmail: mocks.send,
}));
vi.mock("@/platform/logging/structured-log", () => ({ writeStructuredLog: mocks.log }));

import { requestStaffRecoveryAction, resetStaffPasswordAction } from "./actions";

function expectRedirect(path: string) {
  expect(mocks.redirect).toHaveBeenCalledWith(path);
}

describe("staff recovery server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
    mocks.send.mockResolvedValue(undefined);
    mocks.reset.mockResolvedValue({ userId: "faculty-1" });
  });

  it("always redirects to the fixed non-enumerating notice and never logs the token or URL", async () => {
    mocks.request.mockResolvedValue({
      token: "super-secret-reset-token",
      expiresAt: new Date(),
      userId: "faculty-1",
      email: "faculty@example.test",
      firstName: "Faculty",
    });
    const form = new FormData();
    form.set("email", "faculty@example.test");

    await expect(requestStaffRecoveryAction(form)).rejects.toThrow("REDIRECT:/recover?notice=sent");

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("super-secret-reset-token");
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("https://");
  });

  it("uses the same response for unknown accounts and does not send email", async () => {
    mocks.request.mockResolvedValue(null);
    const form = new FormData();
    form.set("email", "unknown@example.test");

    await expect(requestStaffRecoveryAction(form)).rejects.toThrow("REDIRECT:/recover?notice=sent");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("redirects only to fixed local reset paths and never to an external destination", async () => {
    const form = new FormData();
    form.set("token", "//evil.example.test");
    form.set("password", "Valid-Password!2026");
    form.set("confirmPassword", "Valid-Password!2026");

    await expect(resetStaffPasswordAction(form)).rejects.toThrow(
      "REDIRECT:/login?notice=staff-password-reset",
    );
    expectRedirect("/login?notice=staff-password-reset");
    for (const [path] of mocks.redirect.mock.calls) {
      expect(String(path).startsWith("/")).toBe(true);
      expect(String(path).startsWith("//")).toBe(false);
    }
  });

  it("returns mismatch and invalid-token errors to the local recovery path", async () => {
    const mismatch = new FormData();
    mismatch.set("token", "../evil");
    mismatch.set("password", "Valid-Password!2026");
    mismatch.set("confirmPassword", "Different-Password!2026");
    await expect(resetStaffPasswordAction(mismatch)).rejects.toThrow(
      "REDIRECT:/recover/..%2Fevil?error=mismatch",
    );

    mocks.reset.mockRejectedValue(new mocks.MockRecoveryError());
    const invalid = new FormData();
    invalid.set("token", "../evil");
    invalid.set("password", "Valid-Password!2026");
    invalid.set("confirmPassword", "Valid-Password!2026");
    await expect(resetStaffPasswordAction(invalid)).rejects.toThrow(
      "REDIRECT:/recover/..%2Fevil?error=invalid",
    );
    for (const [path] of mocks.redirect.mock.calls) {
      expect(String(path).startsWith("/recover/")).toBe(true);
    }
  });
});
