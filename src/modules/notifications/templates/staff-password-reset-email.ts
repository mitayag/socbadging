import {
  directUrlFallbackHtml,
  directUrlFallbackText,
  emailShell,
  escapeHtml,
  formatDate,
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
  const expiresAt = formatDate(input.expiresAt, input.timeZone);
  return {
    subject: "Reset your HAU SOC staff password",
    text: `Hello ${input.firstName},\n\nA password reset was requested for your HAU SOC staff account. Use the secure link below to choose a new password. This link expires on ${expiresAt} and can be used once.\n\nReset password: ${link}${directUrlFallbackText(link)}\n\nIf you did not request this, you can ignore this email. Your current password remains unchanged.${supportText}\n\nSchool of Computing\nHoly Angel University`,
    html: emailShell(
      `<h1 style="font-size:24px">Reset your staff password</h1><p>Hello ${escapeHtml(
        input.firstName,
      )},</p><p>A password reset was requested for your HAU SOC staff account. Use the secure link below to choose a new password. It expires on <strong>${escapeHtml(
        expiresAt,
      )}</strong> and can be used once.</p><p><a href="${escapeHtml(
        link,
      )}">Reset password</a></p>${directUrlFallbackHtml(link)}${supportHtml}<p>If you did not request this, you can ignore this email. Your current password remains unchanged.</p><p>School of Computing<br />Holy Angel University</p>`,
    ),
  };
}
