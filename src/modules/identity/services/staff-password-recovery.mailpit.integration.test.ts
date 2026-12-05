import { randomUUID } from "node:crypto";

import { hash } from "argon2";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/platform/db/prisma";

import { requestStaffPasswordRecovery } from "./staff-password-recovery";
import { sendStaffPasswordResetEmail } from "./staff-password-recovery-email";

const smtpHost = process.env.MAILPIT_SMTP_HOST;
const apiUrl = process.env.MAILPIT_API_URL;
const enabled = Boolean(smtpHost && apiUrl);
const suffix = randomUUID().slice(0, 8);
const userId = `v113-staff-mailpit-${suffix}`;
const email = `${userId}@example.test`;
const canonical = "https://socbadging.hausoc.org";
const previous = {
  APP_URL: process.env.APP_URL,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_FROM: process.env.SMTP_FROM,
  EMAIL_DELIVERY_MODE: process.env.EMAIL_DELIVERY_MODE,
};

async function clearMailpit() {
  if (apiUrl) await fetch(`${apiUrl}/api/v1/messages`, { method: "DELETE" });
}

async function messagesFor(recipient: string) {
  const response = await fetch(
    `${apiUrl}/api/v1/messages?query=${encodeURIComponent(`to:${recipient}`)}`,
  );
  if (!response.ok) throw new Error("Mailpit message list unavailable.");
  const body = (await response.json()) as { messages?: Array<{ ID: string; Subject: string }> };
  return body.messages ?? [];
}

describe.skipIf(!enabled)("staff password recovery Mailpit delivery", () => {
  beforeAll(async () => {
    process.env.APP_URL = canonical;
    process.env.SMTP_HOST = smtpHost;
    process.env.SMTP_PORT = String(process.env.MAILPIT_SMTP_PORT ?? 1025);
    process.env.SMTP_FROM = "HAU SOC Badging System <badges@example.test>";
    process.env.EMAIL_DELIVERY_MODE = "mailpit";
    await prisma.user.create({
      data: {
        id: userId,
        name: "Mailpit Staff",
        email,
        normalizedEmail: email,
        passwordHash: await hash("Original-Staff-Password!2026", { type: 2 }),
        role: "FACULTY",
        status: "ACTIVE",
      },
    });
    await clearMailpit();
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await prisma.passwordResetToken.deleteMany({ where: { userId } });
    await prisma.auditLog.deleteMany({ where: { entityId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await clearMailpit();
  });

  it("delivers a canonical staff reset link through Mailpit", async () => {
    const recovery = await requestStaffPasswordRecovery(email);
    expect(recovery).not.toBeNull();
    await sendStaffPasswordResetEmail({
      userId,
      to: email,
      firstName: recovery!.firstName,
      token: recovery!.token,
      expiresAt: recovery!.expiresAt,
    });
    const messages = await messagesFor(email);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.Subject).toContain("Reset your HAU SOC staff password");
    const detailResponse = await fetch(
      `${apiUrl}/api/v1/message/${encodeURIComponent(messages[0]!.ID)}`,
    );
    const detail = (await detailResponse.json()) as { Text?: string; HTML?: string };
    const combined = `${detail.Text ?? ""}\n${detail.HTML ?? ""}`;
    expect(combined).not.toContain("localhost");
    const link = [...combined.matchAll(/https?:\/\/[^\s"'<>]+/g)]
      .map((match) => new URL(match[0]))
      .find((url) => url.pathname.startsWith("/recover/"));
    expect(link?.origin).toBe(canonical);
    expect(link?.pathname.startsWith("/recover/")).toBe(true);
  });

  it("does not send recovery email to unknown or administrator accounts", async () => {
    expect(await requestStaffPasswordRecovery("unknown@example.test")).toBeNull();
    expect(await requestStaffPasswordRecovery("administrator@example.test")).toBeNull();
    expect(await messagesFor(email)).toHaveLength(1);
  });
});
