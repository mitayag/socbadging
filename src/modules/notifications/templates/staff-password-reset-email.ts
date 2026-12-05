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

export function renderStaffPasswordResetEmail(input: {
  firstName: string;
  link: string;
  expiresAt: Date;
  supportContact?: string;
  timeZone?: string;
}): RenderedEmail {
  const link = safePublicUrl(input.link);
  if (!link) throw new Error("Staff password reset link must be an HTTP or HTTPS URL");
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
  const expiresAt = formatDateTime(input.expiresAt, input.timeZone ?? "Asia/Manila");
  const logo = institutionalLogoAttachment();
  return {
    subject: "Reset your HAU SOC staff password",
    text: `Hello ${input.firstName},\n\nA password reset was requested for your HAU SOC staff account. Use the secure link below to choose a new password. This link expires on ${expiresAt} (Philippine time) and can be used once.\n\nReset password: ${link}${directUrlFallbackText(link)}\n\nIf you did not request this, you can ignore this email. Your current password remains unchanged.${supportText}\n\nBest regards,\nSchool of Computing\nHoly Angel University`,
    html: brandedEmailShell(
      `<h1 class="email-title" style="margin:0 0 18px;font-size:26px;line-height:1.3;color:#0b2b52">Reset your staff password</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Hello ${escapeHtml(
        input.firstName,
      )},</p><p style="margin:0 0 14px;font-size:15px;line-height:1.65">A password reset was requested for your HAU SOC staff account. Use the secure button below to choose a new password. It expires on <strong>${escapeHtml(
        expiresAt,
      )}</strong> (Philippine time) and can be used once.</p>${emailButton(
        link,
        "Reset Password",
        "#0b2b52",
      )}${directUrlFallbackHtml(
        link,
      )}${supportHtml}<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#5a718c">If you did not request this, you can ignore this email. Your current password remains unchanged.</p><p style="margin:22px 0 0;font-size:15px;line-height:1.65">Best regards,<br />School of Computing<br />Holy Angel University</p>`,
      { accent: "#0b2b52", preheader: "Reset your HAU SOC staff password." },
    ),
    ...(logo ? { attachments: [logo] } : {}),
  };
}
