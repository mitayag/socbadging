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

export function renderFacultyPasswordResetEmail(input: {
  accountKind?: "FACULTY" | "STAFF";
  facultyName: string;
  username: string;
  temporaryPassword: string;
  resetLink: string;
  expiresAt: Date;
  timeZone?: string;
  supportContact?: string;
}): RenderedEmail {
  const kindLabel = input.accountKind === "STAFF" ? "Staff" : "Faculty";
  const resetLink = safePublicUrl(input.resetLink);
  if (!resetLink) throw new Error("Faculty password replacement link must be an HTTP(S) URL");
  const expiresAt = formatDateTime(input.expiresAt, input.timeZone ?? "Asia/Manila");
  const support = input.supportContact
    ? input.supportContact.includes(":")
      ? input.supportContact
      : `mailto:${input.supportContact}`
    : null;
  const supportText = support ? `\n\nSupport: ${support.replace(/^mailto:/, "")}` : "";
  const supportHtml = support
    ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.6">Support: <a href="${escapeHtml(
        support,
      )}">${escapeHtml(support.replace(/^mailto:/, ""))}</a></p>`
    : "";
  const logo = institutionalLogoAttachment();
  return {
    subject: `HAU SOC Badging System — ${kindLabel} Password Reset`,
    text: `Dear ${input.facultyName},

Your HAU SOC Digital Skills Badging System password has been reset by authorized support personnel.

Temporary Login Credentials

Registered Username: ${input.username}
Temporary Password: ${input.temporaryPassword}
Valid Until: ${expiresAt} (Philippine time)

For your security, you must replace your temporary password before accessing the ${kindLabel} Portal.

Change Your Temporary Password: ${resetLink}${directUrlFallbackText(resetLink)}

You may also sign in using the temporary credentials above. The system will require you to establish a new permanent password.

If you did not expect this password reset, please contact the SOC Administrator immediately.${supportText}

Best regards,

School of Computing
Holy Angel University`,
    html: brandedEmailShell(
      `<h1 class="email-title" style="margin:0 0 18px;font-size:26px;line-height:1.3;color:#0b2b52">${kindLabel} Password Reset</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Dear ${escapeHtml(
        input.facultyName,
      )},</p><p style="margin:0 0 14px;font-size:15px;line-height:1.65">Your HAU SOC Digital Skills Badging System password has been reset by authorized support personnel.</p><h2 style="margin:22px 0 10px;font-size:18px;line-height:1.4;color:#0b2b52">Temporary Login Credentials</h2><div style="margin:0 0 18px;padding:16px 18px;border:1px solid #d7e2ef;border-radius:12px;background:#f8fbff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed"><tr><td style="padding:7px 0;font-size:13px;color:#5a718c;width:42%;word-break:break-word">Registered Username</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
        input.username,
      )}</td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c;word-break:break-word">Temporary Password</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word"><span style="font-family:Consolas,Monaco,monospace">${escapeHtml(
        input.temporaryPassword,
      )}</span></td></tr><tr><td style="padding:7px 0;font-size:13px;color:#5a718c;word-break:break-word">Valid Until</td><td style="padding:7px 0;font-size:13px;color:#173b67;font-weight:600;word-break:break-word">${escapeHtml(
        expiresAt,
      )} (Philippine time)</td></tr></table></div><p style="margin:0 0 14px;font-size:15px;line-height:1.65"><strong>For your security, you must replace your temporary password before accessing the ${kindLabel} Portal.</strong></p>${emailButton(
        resetLink,
        "Change Your Temporary Password",
        "#0b2b52",
      )}${directUrlFallbackHtml(
        resetLink,
      )}<p style="margin:0 0 14px;font-size:14px;line-height:1.65">You may also sign in using the temporary credentials above. The system will require you to establish a new permanent password.</p><p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#5a718c">If you did not expect this password reset, please contact the SOC Administrator immediately.</p>${supportHtml}<p style="margin:22px 0 0;font-size:15px;line-height:1.65">Best regards,<br />School of Computing<br />Holy Angel University</p>`,
      {
        accent: "#0b2b52",
        preheader: "Your HAU SOC faculty password was reset. Replace the temporary password now.",
      },
    ),
    ...(logo ? { attachments: [logo] } : {}),
  };
}
