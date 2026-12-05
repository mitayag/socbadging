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
  "If the button above does not open, copy the complete address below and paste it into your browser's address bar.";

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
