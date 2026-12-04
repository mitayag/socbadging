import { describe, expect, it } from "vitest";

import { renderFacultyAccountEmail } from "./faculty-account-email";

const base = {
  facultyName: "Faculty <Name>",
  email: "faculty@example.test",
  departmentName: "School of Computing",
  roleSummary: "Faculty",
  portalUrl: "https://badges.example.edu/login",
};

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
