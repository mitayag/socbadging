import { createHash, randomBytes } from "node:crypto";

import type { FacultyNotification, PrismaClient } from "@prisma/client";

import { applicationUrlFor } from "@/config/app-url";
import { getServerEnv, isRecipientAllowedByPolicy } from "@/config/env";
import { isRecipientSuppressed } from "@/modules/notifications/services/recipient-suppression-core";
import {
  calculateNextAttempt,
  classifySmtpFailure,
} from "@/modules/notifications/services/retry-policy";
import type { DeliveryWorkerConfig } from "@/modules/notifications/services/delivery-worker";
import { decryptSensitiveFacultyResetPayload } from "@/modules/notifications/services/sensitive-payload";
import type { SmtpTransport } from "@/modules/notifications/services/smtp-client";
import { renderFacultyAccountEmail } from "@/modules/notifications/templates/faculty-account-email";
import { renderFacultyPasswordResetEmail } from "@/modules/notifications/templates/faculty-password-reset-email";

const activationLifetimeMs = 48 * 60 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createToken() {
  return randomBytes(32).toString("base64url");
}

function audienceFor(row: { payloadJson: unknown }): "FACULTY" | "STAFF" {
  const payload =
    row.payloadJson && typeof row.payloadJson === "object" && !Array.isArray(row.payloadJson)
      ? (row.payloadJson as Record<string, unknown>)
      : {};
  return payload.audience === "STAFF" ? "STAFF" : "FACULTY";
}

async function fail(
  db: PrismaClient,
  id: string,
  code: string,
  category: string,
  now: Date,
  clearSensitivePayload = false,
) {
  await db.facultyNotification.updateMany({
    where: { id, status: "PROCESSING" },
    data: {
      status: "FAILED",
      attemptCount: { increment: 1 },
      claimToken: null,
      claimExpiresAt: null,
      safeDiagnosticCode: code,
      lastErrorCategory: category,
      ...(clearSensitivePayload ? { payloadEncrypted: null } : {}),
    },
  });
  await db.auditLog.create({
    data: {
      action: "faculty.notification_failed",
      entityType: "FacultyNotification",
      entityId: id,
      contextJson: { safeDiagnosticCode: code, category, at: now.toISOString() },
    },
  });
}

type PasswordResetDeliveryPreparation =
  | { ok: true; email: ReturnType<typeof renderFacultyPasswordResetEmail> }
  | { ok: false; code: string; category: "PERMANENT" | "SUPERSEDED" | "EXPIRED" };

async function preparePasswordResetDelivery(
  db: PrismaClient,
  row: FacultyNotification,
  now: Date,
): Promise<PasswordResetDeliveryPreparation> {
  if (!row.payloadEncrypted) {
    return { ok: false, code: "RESET_PAYLOAD_UNAVAILABLE", category: "PERMANENT" };
  }
  let payload;
  try {
    payload = decryptSensitiveFacultyResetPayload(row.payloadEncrypted);
  } catch {
    return { ok: false, code: "RESET_PAYLOAD_INVALID", category: "PERMANENT" };
  }
  const decision = await db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{
        role: string;
        status: string;
        deletedAt: Date | null;
        mustChangePassword: boolean;
        temporaryPasswordExpiresAt: Date | null;
        passwordResetGeneration: number;
      }>
    >`SELECT role, status, deleted_at AS deletedAt, must_change_password AS mustChangePassword,
        temporary_password_expires_at AS temporaryPasswordExpiresAt,
        password_reset_generation AS passwordResetGeneration
      FROM users WHERE id = ${row.userId} FOR UPDATE`;
    if (!locked || (locked.role !== "FACULTY" && locked.role !== "STAFF")) {
      return { kind: "invalid" as const };
    }
    if (locked.deletedAt || locked.status !== "ACTIVE") return { kind: "invalid" as const };
    if (
      !locked.mustChangePassword ||
      !locked.temporaryPasswordExpiresAt ||
      locked.temporaryPasswordExpiresAt <= now
    ) {
      return { kind: "expired" as const };
    }
    if (locked.passwordResetGeneration !== payload.generation) {
      return { kind: "superseded" as const };
    }
    const token = await tx.passwordResetToken.findFirst({
      where: {
        userId: row.userId,
        tokenHash: hashToken(payload.resetToken),
        usedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    return token ? { kind: "valid" as const } : { kind: "superseded" as const };
  });
  if (decision.kind === "invalid") {
    return { ok: false, code: "RESET_ACCOUNT_INELIGIBLE", category: "PERMANENT" };
  }
  if (decision.kind === "expired") {
    return { ok: false, code: "RESET_CREDENTIALS_EXPIRED", category: "EXPIRED" };
  }
  if (decision.kind === "superseded") {
    return { ok: false, code: "RESET_CREDENTIALS_SUPERSEDED", category: "SUPERSEDED" };
  }
  const resetLink = applicationUrlFor(`/recover/${encodeURIComponent(payload.resetToken)}`);
  return {
    ok: true,
    email: renderFacultyPasswordResetEmail({
      accountKind: audienceFor(row),
      facultyName: payload.facultyName,
      username: payload.username,
      temporaryPassword: payload.temporaryPassword,
      resetLink,
      expiresAt: new Date(payload.expiresAt),
      timeZone: getServerEnv().INSTITUTIONAL_TIMEZONE,
    }),
  };
}

export async function processFacultyNotifications(
  db: PrismaClient,
  smtp: SmtpTransport,
  config: DeliveryWorkerConfig,
  now = new Date(),
) {
  const candidates = await db.facultyNotification.findMany({
    where: {
      OR: [
        { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
        { status: "PROCESSING", claimExpiresAt: { lte: now } },
      ],
    },
    orderBy: { nextAttemptAt: "asc" },
    take: config.batchSize,
  });
  let processed = 0;
  let mailStatus: "ready" | "degraded" = "ready";
  for (const candidate of candidates) {
    const claimToken = crypto.randomUUID();
    const claimExpiresAt = new Date(now.getTime() + config.claimLeaseSeconds * 1000);
    const claimed = await db.facultyNotification.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: { in: ["PENDING", "RETRY_SCHEDULED"] }, nextAttemptAt: { lte: now } },
          { status: "PROCESSING", claimExpiresAt: { lte: now } },
        ],
      },
      data: { status: "PROCESSING", claimToken, claimExpiresAt },
    });
    if (claimed.count !== 1) continue;
    const row = await db.facultyNotification.findUniqueOrThrow({ where: { id: candidate.id } });
    processed += 1;
    if (await isRecipientSuppressed(db, row.recipientEmail)) {
      await fail(db, row.id, "RECIPIENT_SUPPRESSED", "SUPPRESSED", now);
      mailStatus = "degraded";
      continue;
    }
    if (!isRecipientAllowedByPolicy(config.recipientPolicy, row.recipientEmail, config.allowlist)) {
      await fail(db, row.id, "RECIPIENT_NOT_AUTHORIZED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && !config.externalEnabled) {
      await fail(db, row.id, "EXTERNAL_EMAIL_DISABLED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }
    if (config.deliveryChannel === "brevo" && config.controlledAcceptanceOnly) {
      await fail(db, row.id, "CONTROLLED_ACCEPTANCE_REQUIRED", "PERMANENT", now);
      mailStatus = "degraded";
      continue;
    }

    if (row.type === "PASSWORD_RESET") {
      const prepared = await preparePasswordResetDelivery(db, row, now);
      if (!prepared.ok) {
        await fail(db, row.id, prepared.code, prepared.category, now, true);
        mailStatus = "degraded";
        continue;
      }
      try {
        const result = await smtp.send({ to: row.recipientEmail, email: prepared.email });
        await db.facultyNotification.updateMany({
          where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
          data: {
            status: "SENT",
            attemptCount: { increment: 1 },
            claimToken: null,
            claimExpiresAt: null,
            sentAt: now,
            providerStatus: "ACCEPTED",
            providerStatusAt: now,
            providerMessageId: result.messageId?.slice(0, 191) ?? null,
            payloadEncrypted: null,
          },
        });
        await db.auditLog.create({
          data: {
            actorUserId: row.createdByUserId,
            action: "faculty.notification_sent",
            entityType: "FacultyNotification",
            entityId: row.id,
            contextJson: { userId: row.userId, type: row.type },
          },
        });
      } catch (error) {
        const category = classifySmtpFailure(error) === "PERMANENT" ? "PERMANENT" : "TRANSIENT";
        const attemptCount = row.attemptCount + 1;
        if (category === "PERMANENT" || attemptCount >= config.maxAttempts) {
          await fail(db, row.id, "SMTP_DELIVERY_FAILED", category, now, true);
        } else {
          await db.facultyNotification.updateMany({
            where: { id: row.id, status: "PROCESSING" },
            data: {
              status: "RETRY_SCHEDULED",
              attemptCount,
              claimToken: null,
              claimExpiresAt: null,
              lastErrorCategory: category,
              nextAttemptAt: calculateNextAttempt(
                now,
                attemptCount,
                config.retryBaseDelaySeconds,
                3600,
              ),
            },
          });
        }
        mailStatus = "degraded";
      }
      continue;
    }

    let activationUrl: string | undefined;
    let activationExpiresAt: Date | undefined;
    if (row.type === "WELCOME" || row.type === "ACTIVATION_RESEND") {
      const decision = await db.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<
          Array<{
            id: string;
            status: string;
            loginStatus: "CONFIRMED_NEVER" | "PREVIOUSLY_LOGGED_IN" | "UNKNOWN";
            mustChangePassword: boolean;
          }>
        >`SELECT id, status, login_status AS loginStatus, must_change_password AS mustChangePassword FROM users WHERE id = ${row.userId} FOR UPDATE`;
        if (!locked) return { kind: "fail" as const, code: "USER_NOT_FOUND" };
        if (locked.status !== "ACTIVE") return { kind: "none" as const };
        if (locked.loginStatus === "PREVIOUSLY_LOGGED_IN" || locked.loginStatus === "UNKNOWN") {
          return { kind: "none" as const };
        }
        if (!locked.mustChangePassword) return { kind: "none" as const };
        if (row.type === "ACTIVATION_RESEND") {
          await tx.facultyActivationToken.updateMany({
            where: { userId: locked.id, usedAt: null },
            data: { usedAt: now },
          });
        }
        const active = await tx.facultyActivationToken.findFirst({
          where: { userId: locked.id, usedAt: null, expiresAt: { gt: now } },
          select: { id: true },
        });
        if (active) return { kind: "none" as const };
        const token = createToken();
        const expiresAt = new Date(now.getTime() + activationLifetimeMs);
        await tx.facultyActivationToken.create({
          data: {
            userId: locked.id,
            tokenHash: hashToken(token),
            expiresAt,
            createdByUserId: row.createdByUserId,
          },
        });
        await tx.auditLog.create({
          data: {
            action: "faculty.activation_created",
            entityType: "FacultyNotification",
            entityId: row.id,
            contextJson: { userId: locked.id, expiresAt: expiresAt.toISOString() },
          },
        });
        return { kind: "activation" as const, token, expiresAt };
      });
      if (decision.kind === "fail") {
        await fail(db, row.id, decision.code, "PERMANENT", now);
        mailStatus = "degraded";
        continue;
      }
      if (decision.kind === "activation") {
        const staffAudience = audienceFor(row) === "STAFF";
        activationUrl = applicationUrlFor(
          `/${staffAudience ? "staff" : "faculty"}/activate/${encodeURIComponent(decision.token)}`,
        );
        activationExpiresAt = decision.expiresAt;
      }
    }
    const payloadRecord =
      row.payloadJson && typeof row.payloadJson === "object" && !Array.isArray(row.payloadJson)
        ? (row.payloadJson as Record<string, unknown>)
        : {};
    const effectiveAt = new Date(String(payloadRecord.effectiveAt ?? now.toISOString()));
    const accountKind = audienceFor(row);
    const email = renderFacultyAccountEmail({
      kind:
        row.type === "SUSPENDED"
          ? "SUSPENDED"
          : row.type === "REACTIVATED"
            ? "REACTIVATED"
            : row.type === "EXPIRED"
              ? "EXPIRED"
              : "WELCOME",
      accountKind,
      facultyName: row.recipientName,
      email: row.recipientEmail,
      departmentName: row.departmentName ?? "—",
      roleSummary: row.roleSummary ?? (accountKind === "STAFF" ? "Staff" : "Standard Faculty"),
      portalUrl: applicationUrlFor("/login"),
      ...(activationUrl ? { activationUrl } : {}),
      ...(activationExpiresAt ? { activationExpiresAt } : {}),
      effectiveAt,
      timeZone: getServerEnv().INSTITUTIONAL_TIMEZONE,
    });
    try {
      const result = await smtp.send({ to: row.recipientEmail, email });
      await db.facultyNotification.updateMany({
        where: { id: row.id, status: "PROCESSING", claimToken: row.claimToken },
        data: {
          status: "SENT",
          attemptCount: { increment: 1 },
          claimToken: null,
          claimExpiresAt: null,
          sentAt: now,
          providerStatus: "ACCEPTED",
          providerStatusAt: now,
          providerMessageId: result.messageId?.slice(0, 191) ?? null,
        },
      });
      await db.auditLog.create({
        data: {
          actorUserId: row.createdByUserId,
          action: "faculty.notification_sent",
          entityType: "FacultyNotification",
          entityId: row.id,
          contextJson: { userId: row.userId, type: row.type },
        },
      });
    } catch (error) {
      const category = classifySmtpFailure(error) === "PERMANENT" ? "PERMANENT" : "TRANSIENT";
      const attemptCount = row.attemptCount + 1;
      if (attemptCount >= config.maxAttempts) {
        await fail(db, row.id, "SMTP_DELIVERY_FAILED", category, now);
      } else {
        await db.facultyNotification.updateMany({
          where: { id: row.id, status: "PROCESSING" },
          data: {
            status: "RETRY_SCHEDULED",
            attemptCount,
            claimToken: null,
            claimExpiresAt: null,
            lastErrorCategory: category,
            nextAttemptAt: calculateNextAttempt(
              now,
              attemptCount,
              config.retryBaseDelaySeconds,
              3600,
            ),
          },
        });
      }
      mailStatus = "degraded";
    }
  }
  return { processed, mailStatus };
}
