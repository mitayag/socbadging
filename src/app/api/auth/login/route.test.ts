import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  authenticate: vi.fn(),
  consumeRateLimit: vi.fn(),
  createSession: vi.fn(),
  updateStudentLogin: vi.fn(),
}));

vi.mock("@/modules/identity/services/authenticate", () => ({
  authenticateWithPassword: state.authenticate,
}));
vi.mock("@/platform/security/shared-rate-limit", () => ({
  consumeRateLimit: state.consumeRateLimit,
}));
vi.mock("@/platform/db/prisma", () => ({
  prisma: {
    session: { create: state.createSession },
    studentAccount: { updateMany: state.updateStudentLogin },
  },
}));
vi.mock("@/config/env", () => ({
  getServerEnv: () => ({ APP_URL: "http://localhost:3000", TRUST_PROXY: false }),
}));

import { POST } from "./route";

function loginRequest(email = "faculty@example.edu", portal?: "staff" | "student") {
  return new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "x-forwarded-for": "203.0.113.42",
    },
    body: JSON.stringify({
      email,
      password: "A-strong-password-2026!",
      ...(portal ? { portal } : {}),
    }),
  });
}

describe("login route shared rate limit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state.consumeRateLimit.mockResolvedValue({
      allowed: true,
      limit: 10,
      remaining: 9,
      retryAfterSeconds: 0,
    });
    state.authenticate.mockResolvedValue(null);
  });

  it("returns a generic 429 before password verification and does not echo key material", async () => {
    state.consumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 10,
      remaining: 0,
      retryAfterSeconds: 37,
    });

    const response = await POST(loginRequest("Private.User@Example.edu"));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("37");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe('{"error":"Too many requests"}');
    expect(state.authenticate).not.toHaveBeenCalled();
    expect(state.createSession).not.toHaveBeenCalled();
  });

  it("returns the student portal redirect for a STUDENT account", async () => {
    state.authenticate.mockResolvedValue({
      id: "student-1",
      name: "Student User",
      email: "student@example.edu",
      role: "STUDENT",
    });
    state.createSession.mockResolvedValue({ id: "session-1" });

    const response = await POST(loginRequest("student@example.edu", "student"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      role: "STUDENT",
      redirectTo: "/student",
    });
    expect(state.updateStudentLogin).toHaveBeenCalledWith({
      where: { userId: "student-1", firstLoginAt: null },
      data: { firstLoginAt: expect.any(Date) },
    });
    expect(state.updateStudentLogin).toHaveBeenCalledWith({
      where: { userId: "student-1" },
      data: { lastLoginAt: expect.any(Date), loginStatus: "PREVIOUSLY_LOGGED_IN" },
    });
  });

  it("redirects a student with a required password change to the change-password page", async () => {
    state.authenticate.mockResolvedValue({
      id: "student-1",
      name: "Student User",
      email: "student@example.edu",
      role: "STUDENT",
      mustChangePassword: true,
    });
    state.createSession.mockResolvedValue({ id: "session-1" });

    const response = await POST(loginRequest("student@example.edu", "student"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      role: "STUDENT",
      redirectTo: "/student/change-password",
    });
  });

  it("rejects a student using the staff portal and a staff account using the student portal", async () => {
    state.authenticate.mockResolvedValue({
      id: "student-1",
      name: "Student User",
      email: "student@example.edu",
      role: "STUDENT",
    });
    const staffResponse = await POST(loginRequest("student@example.edu", "staff"));
    expect(staffResponse.status).toBe(403);
    expect(state.createSession).not.toHaveBeenCalled();

    state.authenticate.mockResolvedValue({
      id: "faculty-1",
      name: "Faculty User",
      email: "faculty@example.edu",
      role: "FACULTY",
    });
    const studentResponse = await POST(loginRequest("faculty@example.edu", "student"));
    expect(studentResponse.status).toBe(403);
    expect(state.createSession).not.toHaveBeenCalled();
  });

  it("isolates normalized account and untrusted client material in the login policy", async () => {
    await POST(loginRequest(" Private.User@Example.edu "));

    expect(state.consumeRateLimit).toHaveBeenCalledWith({
      policy: "login",
      key: "anonymous\u0000private.user@example.edu",
    });
  });
});
