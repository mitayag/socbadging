import { describe, expect, it } from "vitest";

import { resolveStudentPortalStatus, type StudentPortalAccount } from "./student-portal-status";

const now = new Date("2026-12-06T12:00:00.000Z");
const past = new Date("2026-12-05T12:00:00.000Z");
const future = new Date("2026-12-07T12:00:00.000Z");

function account(overrides: Partial<StudentPortalAccount> = {}): StudentPortalAccount {
  return {
    activatedAt: new Date("2026-12-01T12:00:00.000Z"),
    firstLoginAt: null,
    lastLoginAt: null,
    loginStatus: "CONFIRMED_NEVER",
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    user: { email: "student@example.edu", status: "ACTIVE" },
    ...overrides,
  };
}

describe("student portal status resolver", () => {
  it("reports no portal account when neither an account nor an invitation exists", () => {
    const result = resolveStudentPortalStatus({ now, account: null, activationTokens: [] });
    expect(result.status).toBe("NO_PORTAL_ACCOUNT");
    expect(result.lifecycle).toBe("CONFIRMED_NEVER");
    expect(result.canResetPassword).toBe(false);
    expect(result.activationExpiresAt).toBeNull();
  });

  it("reports pending activation when an unused activation token is still valid", () => {
    const result = resolveStudentPortalStatus({
      now,
      account: null,
      activationTokens: [{ expiresAt: future, usedAt: null }],
    });
    expect(result.status).toBe("PENDING_ACTIVATION");
    expect(result.activationExpiresAt).toEqual(future);
    expect(result.resetBlockedReason).toMatch(/Resend the welcome email/i);
  });

  it("reports activation expired when the newest unused activation token has expired", () => {
    const result = resolveStudentPortalStatus({
      now,
      account: null,
      activationTokens: [{ expiresAt: past, usedAt: null }],
    });
    expect(result.status).toBe("ACTIVATION_EXPIRED");
    expect(result.activationExpiresAt).toEqual(past);
  });

  it("does not treat a used activation token as pending or expired", () => {
    const result = resolveStudentPortalStatus({
      now,
      account: null,
      activationTokens: [{ expiresAt: future, usedAt: past }],
    });
    expect(result.status).toBe("NO_PORTAL_ACCOUNT");
  });

  it("reports active accounts with preserved lifecycle evidence", () => {
    const never = resolveStudentPortalStatus({ now, account: account(), activationTokens: [] });
    expect(never.status).toBe("ACTIVE");
    expect(never.lifecycle).toBe("CONFIRMED_NEVER");
    expect(never.canResetPassword).toBe(true);

    const loggedIn = resolveStudentPortalStatus({
      now,
      account: account({
        loginStatus: "PREVIOUSLY_LOGGED_IN",
        firstLoginAt: past,
        lastLoginAt: past,
      }),
      activationTokens: [],
    });
    expect(loggedIn.status).toBe("ACTIVE");
    expect(loggedIn.lifecycle).toBe("PREVIOUSLY_LOGGED_IN");
    expect(loggedIn.lastLoginAt).toEqual(past);
  });

  it("keeps unknown lifecycle evidence separate from confirmed-never accounts", () => {
    const result = resolveStudentPortalStatus({
      now,
      account: account({
        activatedAt: null,
        loginStatus: "UNKNOWN",
      }),
      activationTokens: [],
    });
    expect(result.status).toBe("UNKNOWN_ACTIVATION_HISTORY");
    expect(result.lifecycle).toBe("UNKNOWN");
    expect(result.canResetPassword).toBe(true);
  });

  it("treats an unknown lifecycle with activation evidence as an active account", () => {
    const result = resolveStudentPortalStatus({
      now,
      account: account({ loginStatus: "UNKNOWN" }),
      activationTokens: [],
    });
    expect(result.status).toBe("ACTIVE");
    expect(result.lifecycle).toBe("UNKNOWN");
  });

  it("gives administrative disablement precedence over activation actions", () => {
    for (const status of ["INACTIVE", "SUSPENDED", "DELETED"] as const) {
      const result = resolveStudentPortalStatus({
        now,
        account: account({ user: { email: "student@example.edu", status } }),
        activationTokens: [{ expiresAt: future, usedAt: null }],
      });
      expect(result.status).toBe("DISABLED");
      expect(result.canResetPassword).toBe(false);
      expect(result.resetBlockedReason).toMatch(/disabled/i);
    }
  });
});
