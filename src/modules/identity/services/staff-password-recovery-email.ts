import "server-only";

import { createHash } from "node:crypto";

import { applicationUrlFor } from "@/config/app-url";
import { getServerEnv, isRecipientAllowedByPolicy, loadEmailDeliveryConfig } from "@/config/env";
import { isRecipientSuppressed } from "@/modules/notifications/services/recipient-suppression-core";
import { createSmtpTransport } from "@/modules/notifications/services/smtp-client";
import { renderStaffPasswordResetEmail } from "@/modules/notifications/templates/staff-password-reset-email";
import { getPublicSystemSettings } from "@/modules/settings/services/system-settings-service";
import { prisma } from "@/platform/db/prisma";

export class StaffPasswordResetEmailUnavailableError extends Error {
  constructor() {
    super("Password reset email is temporarily unavailable. Try again later.");
    this.name = "StaffPasswordResetEmailUnavailableError";
  }
}

export async function sendStaffPasswordResetEmail(input: {
  userId: string;
  to: string;
  firstName: string;
  token: string;
  expiresAt: Date;
}) {
  const config = loadEmailDeliveryConfig(process.env);
  if (config.mode === "brevo" && config.controlledAcceptanceOnly) {
    throw new StaffPasswordResetEmailUnavailableError();
  }
  if (!isRecipientAllowedByPolicy(config.policy, input.to, config.allowlist)) {
    throw new StaffPasswordResetEmailUnavailableError();
  }
  if (await isRecipientSuppressed(prisma, input.to)) {
    throw new StaffPasswordResetEmailUnavailableError();
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { email: true, role: true, status: true, deletedAt: true },
  });
  if (
    !user ||
    user.role !== "FACULTY" ||
    user.status !== "ACTIVE" ||
    user.deletedAt ||
    user.email.trim().toLowerCase() !== input.to.trim().toLowerCase()
  ) {
    throw new StaffPasswordResetEmailUnavailableError();
  }
  const tokenHash = createHash("sha256").update(input.token).digest("hex");
  const token = await prisma.passwordResetToken.findFirst({
    where: {
      userId: input.userId,
      tokenHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  if (!token) throw new StaffPasswordResetEmailUnavailableError();

  let supportContact: string | null = null;
  try {
    supportContact = (await getPublicSystemSettings()).supportContact;
  } catch {
    supportContact = null;
  }
  const link = applicationUrlFor(`/recover/${encodeURIComponent(input.token)}`);
  const email = renderStaffPasswordResetEmail({
    firstName: input.firstName,
    link,
    expiresAt: input.expiresAt,
    timeZone: getServerEnv().INSTITUTIONAL_TIMEZONE,
    ...(supportContact ? { supportContact } : {}),
  });
  const smtp = createSmtpTransport(config.transport);
  try {
    await smtp.send({ to: input.to, email });
  } catch {
    throw new StaffPasswordResetEmailUnavailableError();
  }
}
