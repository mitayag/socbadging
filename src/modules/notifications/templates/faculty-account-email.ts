import {
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailShell,
  escapeHtml,
  formatDate,
  safePublicUrl,
} from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type FacultyAccountEmailKind = "WELCOME" | "SUSPENDED" | "REACTIVATED" | "EXPIRED";

export function renderFacultyAccountEmail(input: {
  kind: FacultyAccountEmailKind;
  facultyName: string;
  email: string;
  departmentName: string;
  roleSummary: string;
  portalUrl: string;
  activationUrl?: string;
  activationExpiresAt?: Date;
  effectiveAt?: Date;
  supportContact?: string;
  timeZone?: string;
}): RenderedEmail {
  const portal = safePublicUrl(input.portalUrl);
  if (!portal) throw new Error("Faculty portal URL must be an HTTP or HTTPS URL");
  const activation = input.activationUrl ? safePublicUrl(input.activationUrl) : null;
  if (input.activationUrl && !activation) throw new Error("Faculty activation URL must be HTTP(S)");
  const support = input.supportContact
    ? input.supportContact.includes(":")
      ? input.supportContact
      : `mailto:${input.supportContact}`
    : null;
  const supportHtml = support
    ? `<p>Support: <a href="${escapeHtml(support)}">${escapeHtml(support.replace(/^mailto:/, ""))}</a></p>`
    : "";
  if (input.kind === "WELCOME") {
    return {
      subject: "HAU SOC Digital Badging System – Faculty Account Activation",
      text: `Dear ${input.facultyName},\n\nYour HAU School of Computing Digital Skills Badging System faculty account has been created.\n\nEmail: ${input.email}\nDepartment: ${input.departmentName}\nAssigned roles: ${input.roleSummary}\nStaff portal: ${portal}\n\n${activation ? `Activate your account and establish your permanent password: ${activation}\nThis single-use link expires on ${formatDate(input.activationExpiresAt ?? new Date(), input.timeZone)}.${directUrlFallbackText(activation)}` : "Sign in with the credentials provided through the authorized secure channel."}\n\nIf you need assistance, coordinate with your Chairperson, Program Coordinator or the Office of the Dean.${support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : ""}\n\nSchool of Computing\nHoly Angel University`,
      html: emailShell(
        `<h1 style="font-size:24px">Faculty Account Activation</h1><p>Dear ${escapeHtml(input.facultyName)},</p><p>Your HAU School of Computing Digital Skills Badging System faculty account has been created.</p><dl><dt>Email</dt><dd>${escapeHtml(input.email)}</dd><dt>Department</dt><dd>${escapeHtml(input.departmentName)}</dd><dt>Assigned roles</dt><dd>${escapeHtml(input.roleSummary)}</dd></dl>${activation ? `<p><a href="${escapeHtml(activation)}">Activate account and set a permanent password</a></p><p>This single-use link expires on <strong>${escapeHtml(formatDate(input.activationExpiresAt ?? new Date(), input.timeZone))}</strong>.</p>${directUrlFallbackHtml(activation)}` : `<p><a href="${escapeHtml(portal)}">Open Staff Portal</a></p>`}${supportHtml}<p>If you need assistance, coordinate with your Chairperson, Program Coordinator or the Office of the Dean.</p><p>School of Computing<br />Holy Angel University</p>`,
      ),
    };
  }
  if (input.kind === "EXPIRED") {
    return {
      subject: "HAU SOC Digital Badging System – Account Access Restored",
      text: `Dear ${input.facultyName},\n\nYour temporary access suspension from the Holy Angel University School of Computing Digital Skills Badging System has ended.\n\nYou may now access the system using your existing account credentials, provided that no other administrative access restrictions apply.\n\nStaff portal: ${portal}\n\nShould you require assistance, kindly coordinate with your designated Chairperson, Program Coordinator or the Office of the Dean.${support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : ""}\n\nBest regards,\n\nSchool of Computing\nHoly Angel University`,
      html: emailShell(
        `<h1 style="font-size:24px">Account Access Restored</h1><p>Dear ${escapeHtml(input.facultyName)},</p><p>Your temporary access suspension from the Holy Angel University School of Computing Digital Skills Badging System has ended.</p><p>You may now access the system using your existing account credentials, provided that no other administrative access restrictions apply.</p><p><a href="${escapeHtml(portal)}">Open Staff Portal</a></p>${supportHtml}<p>Should you require assistance, kindly coordinate with your designated Chairperson, Program Coordinator or the Office of the Dean.</p><p>Best regards,<br />School of Computing<br />Holy Angel University</p>`,
      ),
    };
  }
  const suspended = input.kind === "SUSPENDED";
  return {
    subject: "HAU SOC Digital Badging System – Account Access Notification",
    text: `Dear ${input.facultyName},\n\nPlease be informed that your access to the Holy Angel University School of Computing Digital Skills Badging System has been ${suspended ? "temporarily suspended" : "reactivated"} effective ${formatDate(input.effectiveAt ?? new Date(), input.timeZone)}.\n\n${suspended ? "During this period, you will not be able to access or perform transactions within the system. Your account information, assigned classes and previously issued digital credentials remain preserved." : "You may sign in again through the staff portal with your existing permanent password."}\n\nStaff portal: ${portal}\n\nShould you require clarification or assistance, coordinate with your designated Chairperson, Program Coordinator or the Office of the Dean.${support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : ""}\n\nSchool of Computing\nHoly Angel University`,
    html: emailShell(
      `<h1 style="font-size:24px">Account Access Notification</h1><p>Dear ${escapeHtml(input.facultyName)},</p><p>Your access to the HAU SOC Digital Skills Badging System has been <strong>${suspended ? "temporarily suspended" : "reactivated"}</strong> effective ${escapeHtml(formatDate(input.effectiveAt ?? new Date(), input.timeZone))}.</p><p>${suspended ? "During this period, you will not be able to access or perform transactions. Your account information, assigned classes and previously issued digital credentials remain preserved." : "You may sign in again with your existing permanent password."}</p><p><a href="${escapeHtml(portal)}">Open Staff Portal</a></p>${supportHtml}<p>Coordinate with your Chairperson, Program Coordinator or the Office of the Dean for assistance.</p><p>School of Computing<br />Holy Angel University</p>`,
    ),
  };
}
