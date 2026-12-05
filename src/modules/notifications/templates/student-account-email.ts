import {
  brandedEmailShell,
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailButton,
  escapeHtml,
  formatDateTime,
  institutionalLogoAttachment,
  safePublicUrl,
} from "./template-utils";
import type { RenderedEmail } from "./template-utils";

export type StudentAccountEmailKind = "ACTIVATION" | "RECOVERY";

const maroon = "#7f1d1d";
const philippineTimeZone = "Asia/Manila";

export function renderStudentAccountEmail(input: {
  kind: StudentAccountEmailKind;
  firstName: string;
  link: string;
  expiresAt: Date;
  supportContact?: string;
}): RenderedEmail {
  const activation = input.kind === "ACTIVATION";
  const subject = activation
    ? "Activate your HAU SOC student badge account"
    : "Reset your HAU SOC student badge password";
  const heading = activation ? "Activate your student account" : "Reset your password";
  const action = activation ? "Activate account" : "Choose a new password";
  const support = input.supportContact ? `\n\nSupport: ${input.supportContact}` : "";
  const supportHtml = input.supportContact
    ? `<p>Need help? Contact <a href="${escapeHtml(
        input.supportContact.includes(":")
          ? input.supportContact
          : `mailto:${input.supportContact}`,
      )}">${escapeHtml(input.supportContact)}</a>.</p>`
    : "";
  const link = safePublicUrl(input.link);
  if (!link) throw new Error("Student account link must be an HTTP or HTTPS URL");
  const expiresAt = formatDateTime(input.expiresAt, philippineTimeZone);
  const logo = institutionalLogoAttachment();
  return {
    subject,
    text: `Hello ${input.firstName},\n\n${heading} for the HAU SOC Digital Skills Badging System. This link expires on ${expiresAt} (Philippine time) and can be used once.\n\n${action}: ${link}${directUrlFallbackText(
      link,
    )}${support}\n\nIf you did not request this, you can ignore this email.`,
    html: brandedEmailShell(
      `<h1 class="email-title" style="margin:0 0 18px;font-size:26px;line-height:1.3;color:#0b2b52">${escapeHtml(
        heading,
      )}</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Hello ${escapeHtml(
        input.firstName,
      )},</p><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Use the secure button below for the HAU SOC Digital Skills Badging System. This link expires on <strong>${escapeHtml(
        expiresAt,
      )}</strong> (Philippine time) and can be used once.</p>${emailButton(
        link,
        action,
        maroon,
      )}${directUrlFallbackHtml(
        link,
      )}${supportHtml}<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#5a718c">If you did not request this, you can ignore this email.</p>`,
      { accent: "#0b2b52", preheader: `${heading} for the HAU SOC Badging System.` },
    ),
    ...(logo ? { attachments: [logo] } : {}),
  };
}
