import { describe, expect, it } from "vitest";

import { renderFacultyAccountEmail } from "./faculty-account-email";

const base = {
  facultyName: "Faculty <Name>",
  email: "faculty@example.test",
  departmentName: "School of Computing",
  roleSummary: "Faculty",
  portalUrl: "https://badges.example.edu/login",
};

describe("faculty welcome activation email", () => {
  it("sends activation instructions without any temporary password", () => {
    const email = renderFacultyAccountEmail({
      ...base,
      kind: "WELCOME",
      activationUrl: "https://socbadging.hausoc.org/faculty/activate/sample-token",
      activationExpiresAt: new Date("2026-12-08T02:00:00Z"),
      timeZone: "Asia/Manila",
    });
    expect(email.subject).toBe("HAU SOC Digital Badging System – Faculty Account Activation");
    expect(email.text).toContain("https://socbadging.hausoc.org/faculty/activate/sample-token");
    expect(email.text).toContain("Activate Faculty Account");
    expect(email.text).toContain("Registered login username: faculty@example.test");
    expect(email.text).toContain("Department: School of Computing");
    expect(email.text).toContain("Assigned roles: Faculty");
    expect(email.text).toContain("Philippine time");
    expect(email.text.toLowerCase()).not.toContain("temporary password");
    expect(email.html).toContain('data-direct-url-fallback="true"');
    expect(email.html).not.toContain("localhost");
  });
});

describe("faculty account expiration email", () => {
  it("uses the approved restoration subject and safe body", () => {
    const email = renderFacultyAccountEmail({ ...base, kind: "EXPIRED" });
    expect(email.subject).toBe("HAU SOC Digital Badging System – Account Access Restored");
    expect(email.text).toContain("temporary access suspension");
    expect(email.text).toContain("has ended");
    expect(email.text).toContain("https://badges.example.edu/login");
    expect(email.text).toContain("Chairperson");
    expect(email.text).toContain("Office of the Dean");
    expect(email.text).not.toContain("CONFIDENTIAL");
  });

  it("escapes the faculty name and omits the internal suspension reason", () => {
    const email = renderFacultyAccountEmail({
      ...base,
      kind: "EXPIRED",
      supportContact: "mailto:support@example.test",
    });
    expect(email.html).toContain("Faculty &lt;Name&gt;");
    expect(email.html).not.toContain("Faculty <Name>");
    expect(email.html).toContain("Account Access Restored");
    expect(email.html).not.toContain("CONFIDENTIAL");
    expect(email.text).toContain("support@example.test");
  });
});
