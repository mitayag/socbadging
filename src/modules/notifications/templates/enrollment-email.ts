import {
  brandedEmailShell,
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailButton,
  escapeHtml,
  formatDate,
  formatDateTime,
  institutionalLogoAttachment,
  safePublicUrl,
} from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type EnrollmentEmailKind = "WELCOME" | "REMOVED";
export type EnrollmentAccountState = "PENDING_ACTIVATION" | "PREVIOUSLY_ACTIVATED" | "UNKNOWN";

const maroon = "#7f1d1d";
const philippineTimeZone = "Asia/Manila";

function detailRow(label: string, value: string | undefined) {
  return `<tr><td style="padding:7px 0;font-size:13px;line-height:1.5;color:#5a718c;width:42%;word-break:break-word" valign="top">${escapeHtml(
    label,
  )}</td><td style="padding:7px 0;font-size:13px;line-height:1.5;color:#173b67;font-weight:600;word-break:break-word" valign="top">${escapeHtml(
    value?.trim() || "—",
  )}</td></tr>`;
}

function infoPanel(content: string) {
  return `<div style="margin:18px 0;padding:16px 18px;border:1px solid #d7e2ef;border-radius:12px;background:#f8fbff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed">${content}</table></div>`;
}

function featuresHtml() {
  return `<ul style="margin:10px 0 0;padding-left:20px;font-size:14px;line-height:1.75;color:#173b67"><li>View earned digital badges.</li><li>Download digital credentials.</li><li>Verify digital achievements.</li><li>Share digital badges.</li></ul>`;
}

function accountStatusLabel(state: EnrollmentAccountState) {
  if (state === "PREVIOUSLY_ACTIVATED") return "Active — existing password remains valid";
  if (state === "UNKNOWN") return "Existing account — use your current credentials";
  return "Pending activation";
}

export function renderEnrollmentEmail(input: {
  kind: EnrollmentEmailKind;
  firstName: string;
  studentFullName?: string;
  studentNumber: string;
  loginUsername?: string;
  courseCode: string;
  classCode?: string;
  classTitle: string;
  section: string;
  term: string;
  academicYear: string;
  facultyName: string;
  effectiveAt: Date;
  portalUrl: string;
  activationUrl?: string;
  activationExpiresAt?: Date;
  activationPending?: boolean;
  accountState?: EnrollmentAccountState;
  supportContact?: string;
  institutionName?: string;
}): RenderedEmail {
  const portalUrl = safePublicUrl(input.portalUrl);
  if (!portalUrl) throw new Error("Student portal URL must be an HTTP or HTTPS URL");
  const activationUrl = input.activationUrl ? safePublicUrl(input.activationUrl) : null;
  if (input.activationUrl && !activationUrl) {
    throw new Error("Student activation URL must be an HTTP or HTTPS URL");
  }
  const welcome = input.kind === "WELCOME";
  const accountState = input.accountState ?? (activationUrl ? "PENDING_ACTIVATION" : "UNKNOWN");
  const studentFullName = input.studentFullName?.trim() || input.firstName;
  const loginUsername = input.loginUsername?.trim() || "—";
  const classCode =
    input.classCode?.trim() ||
    (input.section?.trim() ? `${input.courseCode}-${input.section}` : input.courseCode);
  const course = `${input.courseCode} · ${input.classTitle} · Section ${input.section}`;
  const institution = input.institutionName ?? "Holy Angel University — School of Computing";
  const support = input.supportContact
    ? input.supportContact.includes(":")
      ? input.supportContact
      : `mailto:${input.supportContact}`
    : null;
  const supportText = support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : "";
  const supportHtml = support
    ? `<p>Need help? Contact <a href="${escapeHtml(support)}">${escapeHtml(
        support.replace(/^mailto:/, ""),
      )}</a>.</p>`
    : "";
  const subject = welcome
    ? `Welcome to HAU SOC Digital Skills Badging System — ${input.courseCode} ${input.section}`
    : `Removed from ${input.courseCode} — HAU SOC Badging System`;
  const heading = welcome
    ? "Welcome to the Digital Skills Badging System!"
    : "Course enrollment removed";
  const expiration = input.activationExpiresAt ?? input.effectiveAt;
  const expirationText = formatDateTime(expiration, philippineTimeZone);

  const detailsHtml = infoPanel(
    [
      detailRow("Class code", classCode),
      detailRow("Course code", input.courseCode),
      detailRow("Course title", input.classTitle),
      detailRow("Section", input.section),
      detailRow("Academic year", input.academicYear),
      detailRow("Semester / Term", input.term),
      detailRow("Faculty", input.facultyName),
    ].join(""),
  );
  const accountHtml = infoPanel(
    [
      detailRow("Student name", studentFullName),
      detailRow("Student number", input.studentNumber),
      detailRow("Registered login username", loginUsername),
      detailRow("Account access", accountStatusLabel(accountState)),
      detailRow("Student Portal", portalUrl),
    ].join(""),
  );

  let accessHtml: string;
  let accessText: string;
  if (!welcome) {
    accessHtml = `<p>Your access to <strong>${escapeHtml(
      course,
    )}</strong> ends on <strong>${escapeHtml(
      formatDate(input.effectiveAt, philippineTimeZone),
    )}</strong>. Your account, earned badges, credentials and public verification links are not deleted.</p>${emailButton(
      portalUrl,
      "Open Student Portal",
      maroon,
    )}`;
    accessText = `You can still sign in to the Student Portal: ${portalUrl}\nYour account, earned badges and credential records are retained.`;
  } else if (accountState === "PREVIOUSLY_ACTIVATED") {
    accessHtml = `<p>Welcome back! Your existing password remains valid, so no activation is required. Sign in to the Student Portal to view your classes and badges.</p>${emailButton(
      portalUrl,
      "Open Student Portal",
      maroon,
    )}<p>If you cannot access your account, use the Forgot Password recovery process on the student sign-in page.</p>`;
    accessText = `Your existing password remains valid, so no activation is required.\n\nOpen the Student Portal: ${portalUrl}\n\nIf you cannot access your account, use the Forgot Password recovery process on the student sign-in page.`;
  } else if (accountState === "UNKNOWN") {
    accessHtml = `<p>An account already exists for this student record. Use your existing credentials to sign in to the Student Portal. If you cannot access the account, use the Forgot Password recovery process on the student sign-in page.</p>${emailButton(
      portalUrl,
      "Open Student Portal",
      maroon,
    )}`;
    accessText = `An account already exists for this student record. Use your existing credentials to sign in: ${portalUrl}\n\nIf you cannot access the account, use the Forgot Password recovery process on the student sign-in page.`;
  } else if (activationUrl) {
    accessHtml = `<p>You must activate your account and create a personal password before signing in. Use the secure button below.</p>${emailButton(
      activationUrl,
      "Activate Student Account",
      maroon,
    )}<p>This single-use activation link expires on <strong>${escapeHtml(
      expirationText,
    )}</strong> (Philippine time).</p>${directUrlFallbackHtml(activationUrl)}`;
    accessText = `You must activate your account and create a personal password before signing in.\n\nActivate Student Account: ${activationUrl}\nThis single-use activation link expires on ${expirationText} (Philippine time).${directUrlFallbackText(
      activationUrl,
    )}`;
  } else {
    accessHtml = `<p>An activation email was already sent for this account. Check your inbox for the latest link. If it expired or is unavailable, use the Forgot Password recovery process on the student sign-in page or contact support.</p>${emailButton(
      portalUrl,
      "Open Student Portal",
      maroon,
    )}`;
    accessText = `An activation email was already sent for this account. Check your inbox for the latest link. If it expired or is unavailable, use the Forgot Password recovery process on the student sign-in page.\n\nOpen the Student Portal: ${portalUrl}`;
  }

  const text = `Dear ${input.firstName},\n\n${
    welcome
      ? "Welcome to the Holy Angel University School of Computing Digital Skills Badging System. Your enrollment in the following class has been successfully registered."
      : `You were removed from ${course} for ${input.term}, ${input.academicYear}. Effective ${formatDate(
          input.effectiveAt,
          philippineTimeZone,
        )}. Faculty: ${input.facultyName}.\n\nStudent: ${studentFullName}\nStudent number: ${input.studentNumber}`
  }\n\n${
    welcome
      ? `Class code: ${classCode}\nCourse code: ${input.courseCode}\nCourse title: ${input.classTitle}\nSection: ${input.section}\nAcademic year: ${input.academicYear}\nSemester / Term: ${input.term}\nFaculty: ${input.facultyName}\n\nStudent name: ${studentFullName}\nStudent number: ${input.studentNumber}\nRegistered login username: ${loginUsername}\nStudent Portal: ${portalUrl}\n\n${accessText}\n\nStudent Portal features:\n- View earned digital badges.\n- Download digital credentials.\n- Verify digital achievements.\n- Share digital badges.`
      : accessText
  }${supportText}\n\nIf you need assistance, please coordinate with your faculty member or the SOC Administrator.\n\nBest regards,\nSchool of Computing\nHoly Angel University\n\nBadge progress records in this system are not official academic records. Contact the faculty or SOC administrator for official enrollment or grade concerns.`;

  const logo = institutionalLogoAttachment();
  return {
    subject,
    text,
    html: brandedEmailShell(
      `<h1 class="email-title" style="margin:0 0 18px;font-size:26px;line-height:1.3;color:#0b2b52">${escapeHtml(
        heading,
      )}</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Dear ${escapeHtml(
        input.firstName,
      )},</p>${
        welcome
          ? `<p style="margin:0 0 14px;font-size:15px;line-height:1.65">Welcome to the Holy Angel University School of Computing Digital Skills Badging System. Your enrollment in the following class has been successfully registered.</p>${detailsHtml}${accountHtml}${accessHtml}<h2 style="margin:24px 0 0;font-size:18px;line-height:1.4;color:#0b2b52">Student Portal features</h2>${featuresHtml()}`
          : `<p style="margin:0 0 14px;font-size:15px;line-height:1.65">You were removed from <strong>${escapeHtml(
              course,
            )}</strong> for ${escapeHtml(input.term)}, ${escapeHtml(
              input.academicYear,
            )}. Faculty: ${escapeHtml(input.facultyName)}.</p><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Student: <strong>${escapeHtml(
              studentFullName,
            )}</strong> · ${escapeHtml(input.studentNumber)}</p>${detailsHtml}${accountHtml}${accessHtml}`
      }<p style="margin:22px 0 6px;font-size:15px;line-height:1.65">If you need assistance, please coordinate with your faculty member or the SOC Administrator.</p>${supportHtml}<p style="margin:22px 0 0;font-size:15px;line-height:1.65">Best regards,<br />School of Computing<br />Holy Angel University</p><p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#5a718c">Badge progress records in this system are not official academic records. Contact the faculty or SOC administrator for official enrollment or grade concerns.</p><p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#5a718c">${escapeHtml(
        institution,
      )}</p>`,
      {
        accent: "#0b2b52",
        preheader: welcome
          ? `Enrollment confirmed for ${input.courseCode} ${input.section}.`
          : `Enrollment update for ${input.courseCode} ${input.section}.`,
      },
    ),
    ...(logo ? { attachments: [logo] } : {}),
  };
}
