import "server-only";

import { Prisma } from "@prisma/client";
import { hash } from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

import { prisma } from "@/platform/db/prisma";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const tokenSchema = z.string().trim().min(20).max(200);
const passwordSchema = z.string().min(14).max(200);
const resetLifetimeMs = 30 * 60 * 1000;

export class StaffPasswordRecoveryError extends Error {
  constructor(message = "This recovery link is invalid, expired, or already used.") {
    super(message);
    this.name = "StaffPasswordRecoveryError";
  }
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createToken() {
  return randomBytes(32).toString("base64url");
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? "there";
}

export async function requestStaffPasswordRecovery(rawEmail: string) {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return null;
  const normalizedEmail = parsed.data;
  const user = await prisma.user.findFirst({
    where: {
      normalizedEmail,
      role: "FACULTY",
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true, email: true, name: true },
  });
  if (!user) return null;

  const token = createToken();
  const expiresAt = new Date(Date.now() + resetLifetimeMs);
  const result = await prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<
      Array<{ id: string; role: string; status: string; deletedAt: Date | null }>
    >(Prisma.sql`
      SELECT id, role, status, deleted_at AS deletedAt
      FROM users
      WHERE id = ${user.id}
      FOR UPDATE
    `);
    if (!locked || locked.role !== "FACULTY" || locked.status !== "ACTIVE" || locked.deletedAt) {
      return null;
    }
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        action: "staff.password_recovery_requested",
        entityType: "User",
        entityId: user.id,
        contextJson: { selfService: true },
      },
    });
    return {
      token,
      expiresAt,
      userId: user.id,
      email: user.email,
      firstName: firstName(user.name),
    };
  });
  return result;
}

export async function resetStaffPassword(rawToken: string, rawPassword: string) {
  const token = tokenSchema.parse(rawToken);
  const password = passwordSchema.parse(rawPassword);
  const tokenHash = hashToken(token);
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<
      Array<{
        id: string;
        userId: string;
        expiresAt: Date;
        usedAt: Date | null;
        role: string;
        status: string;
        deletedAt: Date | null;
      }>
    >(Prisma.sql`
      SELECT prt.id, prt.user_id AS userId, prt.expires_at AS expiresAt,
        prt.used_at AS usedAt, u.role, u.status, u.deleted_at AS deletedAt
      FROM password_reset_tokens prt
      INNER JOIN users u ON u.id = prt.user_id
      WHERE prt.token_hash = ${tokenHash}
      FOR UPDATE
    `);
    if (
      !row ||
      row.usedAt !== null ||
      row.expiresAt <= new Date() ||
      row.role !== "FACULTY" ||
      row.status !== "ACTIVE" ||
      row.deletedAt
    ) {
      throw new StaffPasswordRecoveryError();
    }
    const passwordHash = await hash(password, { type: 2 });
    await tx.user.update({
      where: { id: row.userId },
      data: {
        passwordHash,
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        sessionVersion: { increment: 1 },
      },
    });
    const sessions = await tx.session.deleteMany({ where: { userId: row.userId } });
    await tx.passwordResetToken.updateMany({
      where: { userId: row.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: row.userId,
        action: "staff.password_reset",
        entityType: "User",
        entityId: row.userId,
        contextJson: {
          selfService: true,
          sessionsInvalidated: sessions.count,
        },
      },
    });
    return { userId: row.userId };
  });
}

export async function getStaffPasswordResetInfo(rawToken: string) {
  const parsed = tokenSchema.safeParse(rawToken);
  if (!parsed.success) return null;
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(parsed.data) },
    select: { userId: true, expiresAt: true, usedAt: true },
  });
  if (!row || row.usedAt !== null || row.expiresAt <= new Date()) return null;
  const user = await prisma.user.findUnique({
    where: { id: row.userId },
    select: { name: true, role: true, status: true, deletedAt: true },
  });
  if (!user || user.role !== "FACULTY" || user.status !== "ACTIVE" || user.deletedAt) return null;
  return { firstName: firstName(user.name) };
}
