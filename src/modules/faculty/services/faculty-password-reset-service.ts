import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { Prisma } from "@prisma/client";
import { hash } from "argon2";
import { z } from "zod";

import { encryptSensitiveFacultyResetPayload } from "@/modules/notifications/services/sensitive-payload";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import { generateTemporaryPassword } from "./temporary-password";

export const FACULTY_TEMPORARY_PASSWORD_TTL_HOURS = z.coerce
  .number()
  .int()
  .min(1)
  .max(24)
  .default(24)
  .parse(process.env.FACULTY_TEMPORARY_PASSWORD_TTL_HOURS);

export class FacultyPasswordResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FacultyPasswordResetError";
  }
}

export type FacultyPasswordResetAuditAction =
  "faculty.access_reset" | "faculty.access_reset_delegated" | "staff.access_reset";

export type FacultyPasswordResetResult = {
  userId: string;
  notificationId: string;
  notificationStatus: "PENDING";
  temporaryPasswordExpiresAt: Date;
  sessionsInvalidated: number;
  auditAction: FacultyPasswordResetAuditAction;
};

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function lifetimeHours() {
  return FACULTY_TEMPORARY_PASSWORD_TTL_HOURS;
}

type LockedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  deletedAt: Date | null;
  loginStatus: "CONFIRMED_NEVER" | "PREVIOUSLY_LOGGED_IN" | "UNKNOWN";
  firstLoginAt: Date | null;
  passwordResetGeneration: number;
};

/**
 * Generates a fresh CSPRNG temporary password on the server, stores only its Argon2id hash,
 * revokes sessions and prior reset tokens, and queues a durable encrypted password-reset email.
 * The plaintext password is never returned to the caller nor written to logs or audit records.
 */
export async function resetFacultyPasswordAndQueueEmail(
  actor: Actor,
  targetUserId: string,
  auditAction: FacultyPasswordResetAuditAction,
): Promise<FacultyPasswordResetResult> {
  const id = z.string().trim().min(1).max(191).parse(targetUserId);
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hash(temporaryPassword, { type: 2 });
  const resetToken = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lifetimeHours() * 60 * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<LockedUser[]>(Prisma.sql`
      SELECT id, name, email, role, status, deleted_at AS deletedAt,
        login_status AS loginStatus, first_login_at AS firstLoginAt,
        password_reset_generation AS passwordResetGeneration
      FROM users
      WHERE id = ${id}
      FOR UPDATE
    `);
    if (!locked) throw new FacultyPasswordResetError("The account could not be found.");
    if (locked.role !== "FACULTY" && locked.role !== "STAFF") {
      throw new FacultyPasswordResetError(
        "Only activated Faculty or Staff accounts can receive an automated password reset.",
      );
    }
    if (locked.deletedAt || locked.status !== "ACTIVE") {
      throw new FacultyPasswordResetError(
        "Only active Faculty or Staff accounts can receive an automated password reset. Preserve the existing activation or suspension workflow.",
      );
    }

    const pendingActivation = await tx.facultyActivationToken.findFirst({
      where: { userId: locked.id, usedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (
      locked.loginStatus !== "PREVIOUSLY_LOGGED_IN" &&
      !locked.firstLoginAt &&
      (pendingActivation || locked.loginStatus === "CONFIRMED_NEVER")
    ) {
      throw new FacultyPasswordResetError(
        "This faculty member has not activated their account yet. Use Resend activation instructions instead.",
      );
    }

    const generation = locked.passwordResetGeneration + 1;
    await tx.user.update({
      where: { id: locked.id },
      data: {
        passwordHash,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: expiresAt,
        passwordResetGeneration: generation,
        sessionVersion: { increment: 1 },
      },
    });
    const sessions = await tx.session.deleteMany({ where: { userId: locked.id } });
    await tx.passwordResetToken.updateMany({
      where: { userId: locked.id, usedAt: null },
      data: { usedAt: now },
    });
    await tx.passwordResetToken.create({
      data: { userId: locked.id, tokenHash: tokenHash(resetToken), expiresAt },
    });

    const notification = await tx.facultyNotification.create({
      data: {
        userId: locked.id,
        type: "PASSWORD_RESET",
        dedupeKey: `faculty:password-reset:${locked.id}:${generation}`,
        recipientEmail: locked.email,
        recipientName: locked.name,
        payloadJson: {
          generation,
          expiresAt: expiresAt.toISOString(),
          audience: locked.role === "STAFF" ? "STAFF" : "FACULTY",
        },
        payloadEncrypted: encryptSensitiveFacultyResetPayload({
          temporaryPassword,
          resetToken,
          generation,
          expiresAt: expiresAt.toISOString(),
          username: locked.email,
          facultyName: locked.name,
        }),
        createdByUserId: actor.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: auditAction,
        entityType: "User",
        entityId: locked.id,
        contextJson: {
          targetEmail: locked.email,
          notificationId: notification.id,
          notificationStatus: "QUEUED",
          sessionsInvalidated: sessions.count,
          generation,
          temporaryPasswordExpiresAt: expiresAt.toISOString(),
        },
      },
    });

    return {
      userId: locked.id,
      notificationId: notification.id,
      notificationStatus: "PENDING" as const,
      temporaryPasswordExpiresAt: expiresAt,
      sessionsInvalidated: sessions.count,
      auditAction,
    };
  });
}
