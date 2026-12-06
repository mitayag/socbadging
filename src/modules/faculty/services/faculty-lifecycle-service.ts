import "server-only";

import { createHash } from "node:crypto";

import { Prisma } from "@prisma/client";
import { hash } from "argon2";
import { z } from "zod";

import { getPermissionScope } from "@/modules/access/services/faculty-permission-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";
import { lockActiveActorAndFacultyTarget } from "@/platform/db/actor-lock";

import { queueFacultyNotification } from "./faculty-notification-service";

const passwordSchema = z.string().min(14).max(200);
const tokenSchema = z.string().trim().min(20).max(200);

export class FacultyLifecycleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FacultyLifecycleError";
  }
}

export const facultyAccountPermissionKeys = [
  "faculty.suspend",
  "faculty.reactivate",
  "faculty.suspension.view",
] as const;
export type FacultyAccountPermission = (typeof facultyAccountPermissionKeys)[number];

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

type FacultyLifecycleDb = Prisma.TransactionClient;

async function lockLifecycleUsers(tx: Prisma.TransactionClient, actor: Actor, userId: string) {
  try {
    return await lockActiveActorAndFacultyTarget(tx, actor, userId);
  } catch (error) {
    if (error instanceof FacultyLifecycleError) throw error;
    throw new FacultyLifecycleError(
      error instanceof Error ? error.message : "Faculty account not found.",
    );
  }
}

async function targetFaculty(userId: string, db: FacultyLifecycleDb = prisma) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      facultyProfile: { select: { departmentId: true, department: { select: { name: true } } } },
    },
  });
  if (!user || user.role !== "FACULTY")
    throw new FacultyLifecycleError("Faculty account not found.");
  return user;
}

async function assertScope(
  actor: Actor,
  permission: string,
  userId: string,
  db: FacultyLifecycleDb = prisma,
) {
  if (actor.role === "ADMIN") return;
  const target = await targetFaculty(userId, db);
  if (target.id === actor.id) throw new FacultyLifecycleError("You cannot modify your own access.");
  const permissionScope = await getPermissionScope(actor, permission);
  if (!permissionScope.any) {
    throw new FacultyLifecycleError("You do not have permission for this account action.");
  }
  const authorization = await db.facultyAccountAuthorization.findUnique({
    where: {
      actorUserId_targetUserId_permission: {
        actorUserId: actor.id,
        targetUserId: userId,
        permission,
      },
    },
  });
  if (!authorization) {
    throw new FacultyLifecycleError(
      "This faculty account is outside your explicitly authorized account scope.",
    );
  }
}

export async function getFacultyAccountAccess(actor: Actor, userId: string) {
  if (actor.role === "ADMIN") {
    await targetFaculty(userId);
    return {
      canAccess: true,
      canSuspend: true,
      canReactivate: true,
      canViewHistory: true,
    };
  }

  const target = await targetFaculty(userId);
  if (target.id === actor.id) throw new FacultyLifecycleError("You cannot modify your own access.");
  const [authorizations, suspendScope, reactivateScope, viewScope] = await Promise.all([
    prisma.facultyAccountAuthorization.findMany({
      where: {
        actorUserId: actor.id,
        targetUserId: userId,
        permission: { in: [...facultyAccountPermissionKeys] },
      },
      select: { permission: true },
    }),
    getPermissionScope(actor, "faculty.suspend"),
    getPermissionScope(actor, "faculty.reactivate"),
    getPermissionScope(actor, "faculty.suspension.view"),
  ]);
  const granted = new Set(authorizations.map((authorization) => authorization.permission));
  const canSuspend = granted.has("faculty.suspend") && suspendScope.any;
  const canReactivate = granted.has("faculty.reactivate") && reactivateScope.any;
  const canViewHistory = granted.has("faculty.suspension.view") && viewScope.any;
  return {
    canAccess: canSuspend || canReactivate || canViewHistory,
    canSuspend,
    canReactivate,
    canViewHistory,
  };
}

export async function grantFacultyAccountAuthorization(
  actor: Actor,
  input: {
    actorUserId: string;
    targetUserId: string;
    permission: FacultyAccountPermission;
  },
) {
  const admin = requireRole(actor, "ADMIN");
  const [grantee, target] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: input.actorUserId } }),
    targetFaculty(input.targetUserId),
  ]);
  if (grantee.role !== "FACULTY" || grantee.status !== "ACTIVE") {
    throw new FacultyLifecycleError(
      "Delegated account authority requires an active faculty account.",
    );
  }
  if (grantee.id === target.id)
    throw new FacultyLifecycleError("Self authorization is not permitted.");
  const authorization = await prisma.$transaction(async (tx) => {
    const row = await tx.facultyAccountAuthorization.upsert({
      where: {
        actorUserId_targetUserId_permission: {
          actorUserId: input.actorUserId,
          targetUserId: input.targetUserId,
          permission: input.permission,
        },
      },
      create: {
        actorUserId: input.actorUserId,
        targetUserId: input.targetUserId,
        permission: input.permission,
        grantedByUserId: admin.id,
      },
      update: { grantedByUserId: admin.id },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "faculty.account_authorization_granted",
        entityType: "FacultyAccountAuthorization",
        entityId: row.id,
        contextJson: { ...input },
      },
    });
    return row;
  });
  return authorization;
}

export async function revokeFacultyAccountAuthorization(actor: Actor, authorizationId: string) {
  const admin = requireRole(actor, "ADMIN");
  const row = await prisma.facultyAccountAuthorization.findUniqueOrThrow({
    where: { id: authorizationId },
  });
  await prisma.$transaction(async (tx) => {
    await tx.facultyAccountAuthorization.delete({ where: { id: row.id } });
    await tx.auditLog.create({
      data: {
        actorUserId: admin.id,
        action: "faculty.account_authorization_revoked",
        entityType: "FacultyAccountAuthorization",
        entityId: row.id,
        contextJson: {
          actorUserId: row.actorUserId,
          targetUserId: row.targetUserId,
          permission: row.permission,
        },
      },
    });
  });
}

export async function listFacultyAccountAuthorizations(actor: Actor, targetUserId: string) {
  requireRole(actor, "ADMIN");
  return prisma.facultyAccountAuthorization.findMany({
    where: { targetUserId },
    include: { actor: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function suspendFaculty(
  actor: Actor,
  userId: string,
  raw: { reason: string; remarks?: string; expiresAt?: string | null },
) {
  await assertScope(actor, "faculty.suspend", userId);
  const reason = raw.reason.trim();
  if (reason.length < 5) throw new FacultyLifecycleError("An administrative reason is required.");
  const expiresAt = raw.expiresAt ? new Date(raw.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.valueOf())) {
    throw new FacultyLifecycleError("Invalid suspension expiration.");
  }
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const lockedTarget = await lockLifecycleUsers(tx, actor, userId);
    await assertScope(actor, "faculty.suspend", userId, tx);
    if (lockedTarget.status === "SUSPENDED")
      throw new FacultyLifecycleError("Account is already suspended.");
    if (lockedTarget.status === "DELETED") throw new FacultyLifecycleError("Account is deleted.");
    const target = await targetFaculty(userId, tx);
    await tx.user.update({
      where: { id: userId },
      data: { status: "SUSPENDED", sessionVersion: { increment: 1 } },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.facultyActivationToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    await tx.passwordResetToken.deleteMany({ where: { userId } });
    const history = await tx.facultySuspensionHistory.create({
      data: {
        userId,
        action: "SUSPENDED",
        previousStatus: target.status,
        newStatus: "SUSPENDED",
        reason,
        remarks: raw.remarks?.trim() || null,
        effectiveAt: now,
        expiresAt,
        actorUserId: actor.id,
        createdByScope: actor.role,
      },
    });
    await queueFacultyNotification(tx, {
      userId,
      type: "SUSPENDED",
      actorUserId: actor.id,
      dedupeKey: `faculty:suspended:${userId}:${history.id}`,
      departmentName: target.facultyProfile?.department?.name ?? null,
      payload: { effectiveAt: now.toISOString(), expiresAt: expiresAt?.toISOString() ?? null },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "faculty.suspended",
        entityType: "User",
        entityId: userId,
        contextJson: { historyId: history.id, expiresAt: expiresAt?.toISOString() ?? null },
      },
    });
    return history;
  });
}

export async function reactivateFaculty(
  actor: Actor,
  userId: string,
  raw: { reason: string; remarks?: string },
) {
  await assertScope(actor, "faculty.reactivate", userId);
  const reason = raw.reason.trim();
  if (reason.length < 5) throw new FacultyLifecycleError("A reactivation reason is required.");
  return prisma.$transaction(async (tx) => {
    const lockedTarget = await lockLifecycleUsers(tx, actor, userId);
    await assertScope(actor, "faculty.reactivate", userId, tx);
    if (lockedTarget.status !== "SUSPENDED")
      throw new FacultyLifecycleError("Account is not suspended.");
    if (actor.role !== "ADMIN") {
      const latest = await tx.facultySuspensionHistory.findFirst({
        where: { userId, action: "SUSPENDED" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { actor: { select: { role: true } } },
      });
      if (latest?.actor.role === "ADMIN") {
        throw new FacultyLifecycleError(
          "Administrator-imposed suspensions require Administrator reactivation.",
        );
      }
    }
    const target = await targetFaculty(userId, tx);
    await tx.user.update({
      where: { id: userId },
      data: { status: "ACTIVE", sessionVersion: { increment: 1 } },
    });
    await tx.session.deleteMany({ where: { userId } });
    const history = await tx.facultySuspensionHistory.create({
      data: {
        userId,
        action: "REACTIVATED",
        previousStatus: "SUSPENDED",
        newStatus: "ACTIVE",
        reason,
        remarks: raw.remarks?.trim() || null,
        effectiveAt: new Date(),
        actorUserId: actor.id,
        createdByScope: actor.role,
      },
    });
    await queueFacultyNotification(tx, {
      userId,
      type: "REACTIVATED",
      actorUserId: actor.id,
      dedupeKey: `faculty:reactivated:${userId}:${history.id}`,
      departmentName: target.facultyProfile?.department?.name ?? null,
      payload: { effectiveAt: history.effectiveAt.toISOString() },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "faculty.reactivated",
        entityType: "User",
        entityId: userId,
        contextJson: { historyId: history.id },
      },
    });
    return history;
  });
}

export async function resendFacultyActivation(actor: Actor, userId: string) {
  await assertScope(actor, "faculty.suspend", userId);
  return prisma.$transaction(async (tx) => {
    const lockedTarget = await lockLifecycleUsers(tx, actor, userId);
    await assertScope(actor, "faculty.suspend", userId, tx);
    if (lockedTarget.status !== "ACTIVE")
      throw new FacultyLifecycleError("Only active faculty can be invited.");
    const target = await targetFaculty(userId, tx);
    const roles = await tx.facultyRoleAssignment.findMany({
      where: { userId },
      include: { role: { select: { name: true } } },
    });
    const notification = await queueFacultyNotification(tx, {
      userId,
      type: "ACTIVATION_RESEND",
      actorUserId: actor.id,
      dedupeKey: `faculty:resend:${userId}:${Date.now()}`,
      departmentName: target.facultyProfile?.department?.name ?? null,
      roleSummary: roles.map((item) => item.role.name).join(", ") || "Standard Faculty",
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "faculty.activation_resent",
        entityType: "User",
        entityId: userId,
        contextJson: { notificationId: notification.id },
      },
    });
    return notification;
  });
}

export async function listFacultySuspensionHistory(actor: Actor, userId: string) {
  await assertScope(actor, "faculty.suspension.view", userId);
  return prisma.facultySuspensionHistory.findMany({
    where: { userId },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function activateFacultyAccount(rawToken: string, rawPassword: string) {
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
        status: string;
        loginStatus: string;
      }>
    >(Prisma.sql`
      SELECT t.id, t.user_id AS userId, t.expires_at AS expiresAt, t.used_at AS usedAt,
        u.status, u.login_status AS loginStatus
      FROM faculty_activation_tokens t
      INNER JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ${tokenHash}
      FOR UPDATE
    `);
    if (
      !row ||
      row.usedAt !== null ||
      row.expiresAt <= new Date() ||
      row.status !== "ACTIVE" ||
      row.loginStatus !== "CONFIRMED_NEVER"
    ) {
      throw new FacultyLifecycleError("Activation link is invalid, expired or already used.");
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
    await tx.session.deleteMany({ where: { userId: row.userId } });
    await tx.facultyActivationToken.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    });
    await tx.facultyActivationToken.updateMany({
      where: { userId: row.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: row.userId,
        action: "faculty.account_activated",
        entityType: "User",
        entityId: row.userId,
      },
    });
    return { userId: row.userId };
  });
}

// Keep Prisma namespace referenced for transaction typing in generated client builds.
export type FacultyLifecycleTransaction = Prisma.TransactionClient;
