import {
  brandedEmailShell,
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailButton,
  emailShell,
  escapeHtml,
  formatDate,
  formatDateTime,
  institutionalLogoAttachment,
  safePublicUrl,
} from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type FacultyAccountEmailKind = "WELCOME" | "SUSPENDED" | "REACTIVATED" | "EXPIRED";

export function renderFacultyAccountEmail(input: {
  kind: FacultyAccountEmailKind;
  accountKind?: "FACULTY" | "STAFF";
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
  const accountKind = input.accountKind ?? "FACULTY";
  const kindLabel = accountKind === "STAFF" ? "Staff" : "Faculty";
  const assistance =
    accountKind === "STAFF"
      ? "coordinate with the SOC Administrator"
      : "coordinate with your Chairperson, Program Coordinator or the Office of the Dean";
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
    const expiresAt = formatDateTime(
      input.activationExpiresAt ?? new Date(),
      input.timeZone ?? "Asia/Manila",
    );
    const logo = institutionalLogoAttachment();
    return {
      subject: `HAU SOC Digital Badging System – ${kindLabel} Account Activation`,
      text: `Dear ${input.facultyName},\n\nYour HAU School of Computing Digital Skills Badging System ${kindLabel.toLowerCase()} account has been created.\n\n${kindLabel} name: ${input.facultyName}\nRegistered login username: ${input.email}\nDepartment: ${input.departmentName}\nAssigned roles: ${input.roleSummary}\nStaff Portal: ${portal}\n\n${activation ? `You must activate your account and establish your permanent password.\n\nActivate Faculty Account: ${activation}\nThis single-use link expires on ${expiresAt} (Philippine time).${directUrlFallbackText(activation)}` : "Sign in with the credentials provided through the authorized secure channel."}\n\nIf you need assistance, ${assistance}.${support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : ""}\n\nBest regards,\nSchool of Computing\nHoly Angel University`,
      html: brandedEmailShell(
        `<h1 class="email-title" style="margin:0 0 18px;font-size:26px;line-height:1.3;color:#0b2b52">${kindLabel} Account Activation</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Dear ${escapeHtml(
          input.facultyName,
        )},</p><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Your HAU School of Computing Digital Skills Badging System ${kindLabel.toLowerCase()} account has been created.</p><div style="margin:18px 0;padding:16px 18px;border:1px solid #d7e2ef;border-radius:12px;background:#f8fbff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed"><tr><td style="padding:7px 0;font-size:13px;color:#5a718c;width:42%;word-break:break-word">${kindLabel} name</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
          input.facultyName,
        )}</td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c">Registered login username</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
          input.email,
        )}</td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c">Department</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
          input.departmentName,
        )}</td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c">Assigned roles</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
          input.roleSummary,
        )}</td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c">Staff Portal</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
          portal,
        )}</td></tr></table></div>${
          activation
            ? `<p style="margin:0 0 14px;font-size:15px;line-height:1.65">You must activate your account and establish your permanent password.</p>${emailButton(
                activation,
                `Activate ${kindLabel} Account`,
                "#0b2b52",
              )}<p style="margin:0 0 14px;font-size:14px;line-height:1.6">This single-use link expires on <strong>${escapeHtml(
                expiresAt,
              )}</strong> (Philippine time).</p>${directUrlFallbackHtml(activation)}`
            : `<p style="margin:0 0 14px;font-size:15px;line-height:1.65">Sign in with the credentials provided through the authorized secure channel.</p>${emailButton(
                portal,
                "Open Staff Portal",
                "#0b2b52",
              )}`
        }${supportHtml}<p style="margin:22px 0 0;font-size:15px;line-height:1.65">If you need assistance, ${assistance}.</p><p style="margin:22px 0 0;font-size:15px;line-height:1.65">Best regards,<br />School of Computing<br />Holy Angel University</p>`,
        {
          accent: "#0b2b52",
          preheader: `Your HAU SOC ${kindLabel.toLowerCase()} account is ready for activation.`,
        },
      ),
      ...(logo ? { attachments: [logo] } : {}),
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
