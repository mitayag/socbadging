import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { isProductionSafePublicUrl } from "@/config/public-origin";

export type NotificationTemplateInput = {
  recipientFirstName: string;
  recipientDisplayName?: string;
  achievementDescription?: string;
  portalUrl?: string;
  badgeName: string;
  badgeImageUrl?: string;
  issuerName: string;
  verificationUrl: string;
  occurredAt: Date;
  expiresAt?: Date;
  supportContact?: string;
};

export function safePublicUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (process.env.NODE_ENV === "production" && !isProductionSafePublicUrl(url.toString())) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

const directUrlFallbackLabel =
  "Having trouble opening the button? Copy the complete address below and paste it into your browser's address bar.";

export function directUrlFallbackHtml(value: string): string {
  const url = safePublicUrl(value);
  if (!url) return "";
  return `<div data-direct-url-fallback="true" style="margin:18px 0 0;padding:12px 14px;border:1px solid #d7e2ef;border-radius:10px;background:#f8fbff"><p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#4a6382">${directUrlFallbackLabel}</p><p style="margin:0;font-size:12px;line-height:1.55;color:#173b67;word-break:break-all"><span style="font-family:Consolas,Monaco,monospace">${escapeHtml(url)}</span></p></div>`;
}

export function directUrlFallbackText(value: string): string {
  const url = safePublicUrl(value);
  if (!url) return "";
  return `\n\n${directUrlFallbackLabel}\n${url}`;
}

export type EmailInlineAttachment = {
  filename: string;
  content: Buffer;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  cid: string;
  contentDisposition: "inline";
};

export type RenderedEmail = {
  subject: string;
  text: string;
  html: string;
  attachments?: EmailInlineAttachment[];
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };
    return entities[character] ?? character;
  });
}

export function formatDate(value: Date, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone,
  }).format(value);
}

export function formatDateTime(value: Date, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(value);
}

export function emailShell(content: string): string {
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f5f8fc;color:#173b67;font-family:Arial,sans-serif"><main style="max-width:620px;margin:0 auto;padding:32px"><div style="background:#fff;border:1px solid #d7e2ef;border-radius:16px;padding:32px"><p style="font-weight:700;margin:0">HAU SOC</p><p style="margin:4px 0 24px">Badging System</p>${content}</div></main></body></html>`;
}

const logoCid = "hau-soc-logo@socbadging.hausoc.org";
let cachedLogo: EmailInlineAttachment | null | undefined;

export function institutionalLogoAttachment(): EmailInlineAttachment | null {
  if (cachedLogo !== undefined) return cachedLogo;
  try {
    cachedLogo = {
      filename: "hausoclogo.png",
      content: readFileSync(resolve(process.cwd(), "public/images/hausoclogo.png")),
      contentType: "image/png",
      cid: logoCid,
      contentDisposition: "inline",
    };
  } catch {
    cachedLogo = null;
  }
  return cachedLogo;
}

export function emailButton(href: string, label: string, accent = "#0b2b52"): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0"><tr><td style="border-radius:8px;background:${accent}"><a href="${escapeHtml(
    href,
  )}" style="display:inline-block;padding:14px 24px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;border-radius:8px">${escapeHtml(
    label,
  )}</a></td></tr></table>`;
}

export function brandedEmailShell(
  content: string,
  options: { accent?: string; preheader?: string } = {},
): string {
  const accent = options.accent ?? "#0b2b52";
  const preheader = options.preheader
    ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:#f5f8fc">${escapeHtml(
        options.preheader,
      )}</div>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>HAU SOC Digital Skills Badging System</title><style>@media only screen and (max-width:600px){.email-shell{padding:0 !important}.email-card{padding:22px !important}.email-title{font-size:22px !important}.email-button a{display:block !important;text-align:center !important}.email-url{font-size:11px !important}}</style></head><body style="margin:0;padding:0;background:#eef4fb;color:#173b67;font-family:Arial,Helvetica,sans-serif">${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef4fb"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-shell" style="width:100%;max-width:600px;margin:0 auto"><tr><td style="background:${accent};border-radius:14px 14px 0 0;padding:20px 24px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding-right:14px"><img src="cid:${logoCid}" width="56" height="56" alt="Holy Angel University School of Computing logo" style="display:block;width:56px;height:56px;border:0;border-radius:10px;background:#ffffff" /></td><td valign="middle"><div style="color:#ffffff;font-size:20px;line-height:1.2;font-weight:700;letter-spacing:0.02em">HAU SOC</div><div style="color:#dbe8f6;font-size:13px;line-height:1.4;margin-top:4px">Digital Skills Badging System</div></td></tr></table></td></tr><tr><td class="email-card" style="background:#ffffff;padding:30px 32px;border-left:1px solid #d7e2ef;border-right:1px solid #d7e2ef">${content}</td></tr><tr><td style="background:#f8fbff;border:1px solid #d7e2ef;border-top:0;border-radius:0 0 14px 14px;padding:18px 24px;text-align:center"><p style="margin:0;font-size:12px;line-height:1.6;color:#4a6382">HAU SOC Digital Skills Badging System<br />This is an automatically generated email.</p></td></tr></table></td></tr></table></body></html>`;
}
