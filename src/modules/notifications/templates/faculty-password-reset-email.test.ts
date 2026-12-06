import { describe, expect, it } from "vitest";

import { renderFacultyPasswordResetEmail } from "./faculty-password-reset-email";

const resetLink = "https://socbadging.hausoc.org/recover/sample-reset-token";

describe("faculty password reset email", () => {
  it("contains the username, temporary password, expiration, and replacement link", () => {
    const email = renderFacultyPasswordResetEmail({
      facultyName: "Faculty <Name>",
      username: "faculty@example.test",
      temporaryPassword: "TempPassword!2026Secure",
      resetLink,
      expiresAt: new Date("2026-12-07T02:30:00Z"),
      timeZone: "Asia/Manila",
    });
    expect(email.subject).toBe("HAU SOC Badging System — Faculty Password Reset");
    expect(email.text).toContain("Registered Username: faculty@example.test");
    expect(email.text).toContain("Temporary Password: TempPassword!2026Secure");
    expect(email.text).toContain("December 7, 2026");
    expect(email.text).toContain("Philippine time");
    expect(email.text).toContain(resetLink);
    expect(email.text).toContain("HAU SOC Digital Skills Badging System");
    expect(email.text).toContain("Holy Angel University");
    expect(email.text).toContain(
      "Having trouble opening the button? Copy the complete address below and paste it into your browser's address bar.",
    );
    expect(email.html).toContain('data-direct-url-fallback="true"');
    expect(email.html).toContain("cid:hau-soc-logo@socbadging.hausoc.org");
    expect(email.html).toContain("Faculty &lt;Name&gt;");
    expect(email.html).not.toContain("Faculty <Name>");
    expect(email.html).toContain("TempPassword!2026Secure");
  });

  it("uses the canonical configured production origin", () => {
    const email = renderFacultyPasswordResetEmail({
      facultyName: "Faculty",
      username: "faculty@example.test",
      temporaryPassword: "TempPassword!2026Secure",
      resetLink,
      expiresAt: new Date("2026-12-07T02:30:00Z"),
      timeZone: "Asia/Manila",
    });
    expect(email.text).toContain("https://socbadging.hausoc.org/recover/");
    expect(email.html).toContain("https://socbadging.hausoc.org/recover/");
  });

  it("rejects non-HTTP replacement links", () => {
    expect(() =>
      renderFacultyPasswordResetEmail({
        facultyName: "Faculty",
        username: "faculty@example.test",
        temporaryPassword: "TempPassword!2026Secure",
        resetLink: "javascript:alert(1)",
        expiresAt: new Date(),
      }),
    ).toThrow();
  });
});
