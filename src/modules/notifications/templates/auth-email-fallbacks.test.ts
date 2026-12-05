import { describe, expect, it } from "vitest";

import { renderEnrollmentEmail } from "./enrollment-email";
import { renderFacultyAccountEmail } from "./faculty-account-email";
import { renderStaffPasswordResetEmail } from "./staff-password-reset-email";
import { renderStudentAccountEmail } from "./student-account-email";

const canonical = "https://socbadging.hausoc.org";
const expiresAt = new Date("2026-12-06T00:00:00Z");

function expectFallback(
  email: { text: string; html: string },
  expectedUrl: string,
  route: string,
  token: string,
) {
  expect(email.text).toContain(
    "If the button above does not open, copy the complete address below and paste it into your browser's address bar.",
  );
  expect(email.text).toContain(expectedUrl);
  expect(email.html).toContain('data-direct-url-fallback="true"');
  expect(email.html).toContain(
    "If the button above does not open, copy the complete address below and paste it into your browser's address bar.",
  );

  const document = new DOMParser().parseFromString(email.html, "text/html");
  const fallback = document.querySelector("[data-direct-url-fallback]");
  expect(fallback).not.toBeNull();
  expect(fallback?.querySelector("a")).toBeNull();
  expect(fallback?.textContent).toContain(expectedUrl);
  expect(new URL(expectedUrl).pathname).toContain(route);
  expect(expectedUrl).toContain(token);
}

describe("authentication email direct URL fallbacks", () => {
  it("includes a copyable fallback in student activation mail", () => {
    const token = "student-activation-token";
    const url = `${canonical}/student/activate/${token}`;
    expectFallback(
      renderStudentAccountEmail({
        kind: "ACTIVATION",
        firstName: "Test",
        link: url,
        expiresAt,
      }),
      url,
      "/student/activate/",
      token,
    );
  });

  it("includes a copyable fallback in student recovery mail", () => {
    const token = "student-recovery-token";
    const url = `${canonical}/student/recover/${token}`;
    expectFallback(
      renderStudentAccountEmail({
        kind: "RECOVERY",
        firstName: "Test",
        link: url,
        expiresAt,
      }),
      url,
      "/student/recover/",
      token,
    );
  });

  it("includes a copyable fallback in student welcome resend mail", () => {
    const token = "welcome-resend-token";
    const url = `${canonical}/student/activate/${token}`;
    expectFallback(
      renderEnrollmentEmail({
        kind: "WELCOME",
        firstName: "Test",
        studentNumber: "2026-0001",
        courseCode: "TEST-101",
        classTitle: "Testing",
        section: "A",
        term: "First Semester",
        academicYear: "2026-2027",
        facultyName: "Faculty",
        effectiveAt: expiresAt,
        portalUrl: `${canonical}/student/login`,
        activationUrl: url,
        activationExpiresAt: expiresAt,
      }),
      url,
      "/student/activate/",
      token,
    );
  });

  it("includes a copyable fallback in faculty activation mail", () => {
    const token = "faculty-activation-token";
    const url = `${canonical}/faculty/activate/${token}`;
    expectFallback(
      renderFacultyAccountEmail({
        kind: "WELCOME",
        facultyName: "Faculty",
        email: "faculty@example.test",
        departmentName: "SOC",
        roleSummary: "Faculty",
        portalUrl: `${canonical}/login`,
        activationUrl: url,
        activationExpiresAt: expiresAt,
      }),
      url,
      "/faculty/activate/",
      token,
    );
  });

  it("includes a copyable fallback in staff password reset mail", () => {
    const token = "staff-reset-token";
    const url = `${canonical}/recover/${token}`;
    expectFallback(
      renderStaffPasswordResetEmail({
        firstName: "Faculty",
        link: url,
        expiresAt,
      }),
      url,
      "/recover/",
      token,
    );
  });
});
