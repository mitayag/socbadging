import {
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailShell,
  escapeHtml,
  formatDate,
  safePublicUrl,
} from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type EnrollmentEmailKind = "WELCOME" | "REMOVED";

export function renderEnrollmentEmail(input: {
  kind: EnrollmentEmailKind;
  firstName: string;
  studentNumber: string;
  courseCode: string;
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
  const course = `${input.courseCode} · ${input.classTitle} · Section ${input.section}`;
  const faculty = input.facultyName;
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
    ? `Welcome to ${input.courseCode} — HAU SOC Badging System`
    : `Removed from ${input.courseCode} — HAU SOC Badging System`;
  const heading = welcome ? "Welcome to your badge course" : "Course enrollment removed";
  const access = welcome
    ? activationUrl
      ? `Activate your student account: ${activationUrl}\nThis link expires on ${formatDate(
          input.activationExpiresAt ?? input.effectiveAt,
        )} and can be used once.${directUrlFallbackText(activationUrl)}`
      : input.activationPending
        ? `An activation email was already sent for this account. Check your inbox for the latest link. If it expired or is unavailable, use the Student Portal recovery process or contact support: ${portalUrl}`
        : `Sign in to the Student Portal with your existing account: ${portalUrl}\nIf you cannot access it, use the Forgot Password recovery process on the student sign-in page or contact support.`
    : `You can still sign in to the Student Portal: ${portalUrl}\nYour account, earned badges and credential records are retained.`;
  const accessHtml = welcome
    ? activationUrl
      ? `<p>Use the secure link below to activate your student account. It expires on <strong>${escapeHtml(
          formatDate(input.activationExpiresAt ?? input.effectiveAt),
        )}</strong> and can be used once.</p><p><a href="${escapeHtml(
          activationUrl,
        )}">Activate student account</a></p>${directUrlFallbackHtml(activationUrl)}`
      : input.activationPending
        ? `<p>An activation email was already sent for this account. Check your inbox for the latest link. If it expired or is unavailable, use the Student Portal recovery process or contact support.</p><p><a href="${escapeHtml(
            portalUrl,
          )}">Open Student Portal</a></p>`
        : `<p>Sign in to the Student Portal with your existing account.</p><p><a href="${escapeHtml(
            portalUrl,
          )}">Open Student Portal</a></p><p>If you cannot access it, use the Forgot Password recovery process on the student sign-in page or contact support.</p>`
    : `<p>Your access to <strong>${escapeHtml(course)}</strong> ends on <strong>${escapeHtml(
        formatDate(input.effectiveAt),
      )}</strong>. Your account, earned badges, credentials and public verification links are not deleted.</p><p><a href="${escapeHtml(
        portalUrl,
      )}">Open Student Portal</a></p>`;
  const text = `Hello ${input.firstName},\n\nStudent number: ${input.studentNumber}\n\n${
    welcome
      ? `You are enrolled in ${course} for ${input.term}, ${input.academicYear}. Faculty: ${faculty}.`
      : `You were removed from ${course} for ${input.term}, ${input.academicYear}. Effective ${formatDate(
          input.effectiveAt,
        )}. Faculty: ${faculty}.`
  }\n\n${access}${supportText}\n\nBadge progress records in this system are not official academic records. Contact the faculty or SOC administrator for official enrollment or grade concerns.\n\n${institution}`;
  return {
    subject,
    text,
    html: emailShell(
      `<h1 style="font-size:24px">${escapeHtml(heading)}</h1><p>Hello ${escapeHtml(
        input.firstName,
      )},</p><p>Student number: <strong>${escapeHtml(input.studentNumber)}</strong></p><p>${
        welcome
          ? `You are enrolled in <strong>${escapeHtml(course)}</strong> for ${escapeHtml(
              input.term,
            )}, ${escapeHtml(input.academicYear)}. Faculty: ${escapeHtml(faculty)}.`
          : `You were removed from <strong>${escapeHtml(course)}</strong> for ${escapeHtml(
              input.term,
            )}, ${escapeHtml(input.academicYear)}. Effective <strong>${escapeHtml(
              formatDate(input.effectiveAt),
            )}</strong>. Faculty: ${escapeHtml(faculty)}.`
      }</p>${accessHtml}${supportHtml}<p>Badge progress records in this system are not official academic records. Contact the faculty or SOC administrator for official enrollment or grade concerns.</p><p>${escapeHtml(
        institution,
      )}</p>`,
    ),
  };
}
