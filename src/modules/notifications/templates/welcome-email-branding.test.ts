import { describe, expect, it } from "vitest";

import { renderEnrollmentEmail } from "./enrollment-email";
import { renderFacultyAccountEmail } from "./faculty-account-email";
import { renderStaffPasswordResetEmail } from "./staff-password-reset-email";
import { renderStudentAccountEmail } from "./student-account-email";

const canonical = "https://socbadging.hausoc.org";
const expiresAt = new Date("2026-12-07T02:30:00Z");
const token = "diagnostic-token-not-real";
const base = {
  kind: "WELCOME" as const,
  firstName: "Maria",
  studentFullName: "Maria Santos",
  studentNumber: "2026-00123",
  loginUsername: "maria.santos@example.test",
  courseCode: "IT-401",
  classCode: "IT-401-A",
  classTitle: "Capstone Project",
  section: "A",
  term: "First Semester",
  academicYear: "2026-2027",
  facultyName: "Prof. Juan Dela Cruz",
  effectiveAt: expiresAt,
  portalUrl: `${canonical}/student/login`,
};

describe("branded student welcome email", () => {
  it("uses the approved subject, heading, greeting, and stored enrollment details", () => {
    const email = renderEnrollmentEmail({
      ...base,
      activationUrl: `${canonical}/student/activate/${token}`,
      activationExpiresAt: expiresAt,
      accountState: "PENDING_ACTIVATION",
    });

    expect(email.subject).toBe("Welcome to HAU SOC Digital Skills Badging System — IT-401 A");
    expect(email.html).toContain("Welcome to the Digital Skills Badging System!");
    expect(email.html).toContain("Dear Maria,");
    expect(email.html).toContain("IT-401-A");
    expect(email.html).toContain("Capstone Project");
    expect(email.html).toContain("2026-2027");
    expect(email.html).toContain("First Semester");
    expect(email.html).toContain("Prof. Juan Dela Cruz");
    expect(email.html).toContain("Maria Santos");
    expect(email.html).toContain("2026-00123");
    expect(email.html).toContain("maria.santos@example.test");
    expect(email.html).toContain("Pending activation");
    expect(email.html).toContain("Activate Student Account");
    expect(email.html).toContain("December 7, 2026");
    expect(email.html).toContain("10:30");
    expect(email.html).toContain("GMT+8");
    expect(email.html).toContain(`/student/activate/${token}`);
    expect(email.html).toContain("Having trouble opening the button?");
    expect(email.html).toContain("word-break:break-all");
    expect(email.html).toContain('alt="Holy Angel University School of Computing logo"');
    expect(email.html).toContain("View earned digital badges");
    expect(email.html).toContain("Download digital credentials");
    expect(email.html).toContain("Verify digital achievements");
    expect(email.html).toContain("Share digital badges");
    expect(email.html).toContain("School of Computing");
    expect(email.text).toContain("Class code: IT-401-A");
    expect(email.text).toContain("Registered login username: maria.santos@example.test");
    expect(email.text).toContain(`https://socbadging.hausoc.org/student/activate/${token}`);
    expect(email.html).not.toContain("localhost");
    expect(email.attachments?.[0]).toMatchObject({
      cid: "hau-soc-logo@socbadging.hausoc.org",
      contentType: "image/png",
      contentDisposition: "inline",
    });
  });

  it("uses the previously activated content without an activation button", () => {
    const email = renderEnrollmentEmail({ ...base, accountState: "PREVIOUSLY_ACTIVATED" });
    expect(email.html).toContain("existing password remains valid");
    expect(email.html).toContain("Open Student Portal");
    expect(email.html).toContain("Forgot Password");
    expect(email.html).not.toContain("Activate Student Account");
    expect(email.html).not.toContain("Pending activation");
    expect(email.text).toContain("existing password remains valid");
  });

  it("uses neutral guidance for unknown login history", () => {
    const email = renderEnrollmentEmail({ ...base, accountState: "UNKNOWN" });
    expect(email.html).toContain("Existing account");
    expect(email.html).toContain("existing credentials");
    expect(email.html).not.toContain("Activate Student Account");
    expect(email.html).not.toContain("never activated");
  });

  it("escapes dynamic enrollment values and long URLs safely", () => {
    const email = renderEnrollmentEmail({
      ...base,
      studentFullName: 'Maria <script>alert("x")</script> Santos',
      classTitle: "Capstone <b>Project</b>",
      activationUrl: `${canonical}/student/activate/${"x".repeat(180)}`,
      activationExpiresAt: expiresAt,
      accountState: "PENDING_ACTIVATION",
    });
    expect(email.html).toContain("Maria &lt;script&gt;");
    expect(email.html).not.toContain("<script>alert");
    expect(email.html).toContain("Capstone &lt;b&gt;Project&lt;/b&gt;");
    expect(email.html).toContain("word-break:break-all");
  });
});

describe("branded faculty and recovery emails", () => {
  it("brands the faculty activation email with account details and Philippine expiry", () => {
    const email = renderFacultyAccountEmail({
      kind: "WELCOME",
      facultyName: "Prof. Juan Dela Cruz",
      email: "faculty@example.test",
      departmentName: "School of Computing",
      roleSummary: "Faculty",
      portalUrl: `${canonical}/login`,
      activationUrl: `${canonical}/faculty/activate/${token}`,
      activationExpiresAt: expiresAt,
      timeZone: "Asia/Manila",
    });
    expect(email.html).toContain("Digital Skills Badging System");
    expect(email.html).toContain("Registered login username");
    expect(email.html).toContain("faculty@example.test");
    expect(email.html).toContain("Staff Portal");
    expect(email.html).toContain("Activate Faculty Account");
    expect(email.html).toContain("December 7, 2026");
    expect(email.html).toContain("10:30");
    expect(email.html).toContain("Having trouble opening the button?");
    expect(email.html).toContain('alt="Holy Angel University School of Computing logo"');
    expect(email.attachments?.[0]?.cid).toBe("hau-soc-logo@socbadging.hausoc.org");
  });

  it("brands student and staff recovery emails and preserves fallbacks", () => {
    const student = renderStudentAccountEmail({
      kind: "RECOVERY",
      firstName: "Maria",
      link: `${canonical}/student/recover/${token}`,
      expiresAt,
    });
    const staff = renderStaffPasswordResetEmail({
      firstName: "Juan",
      link: `${canonical}/recover/${token}`,
      expiresAt,
    });
    for (const email of [student, staff]) {
      expect(email.html).toContain("Digital Skills Badging System");
      expect(email.html).toContain("Having trouble opening the button?");
      expect(email.html).toContain('alt="Holy Angel University School of Computing logo"');
      expect(email.html).not.toContain("localhost");
      expect(email.attachments?.[0]?.cid).toBe("hau-soc-logo@socbadging.hausoc.org");
    }
    expect(student.html).toContain("December 7, 2026");
    expect(student.html).toContain("10:30");
    expect(staff.html).toContain("December 7, 2026");
  });
});
