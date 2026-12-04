import "server-only";

import { AuthorizationError, requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { maskEmail } from "@/modules/notifications/services/notification-query-service";
import {
  RecipientSuppressedError,
  isRecipientSuppressed,
} from "@/modules/notifications/services/recipient-suppression-core";
import { prisma } from "@/platform/db/prisma";

async function requireCurrentAdministrator(actor: Actor) {
  const current = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { role: true, status: true, deletedAt: true },
  });
  if (
    !current ||
    current.role !== "ADMIN" ||
    current.status !== "ACTIVE" ||
    current.deletedAt !== null
  ) {
    throw new AuthorizationError("Active Administrator access required");
  }
}

export type BackupNotificationListItem = {
  id: string;
  eventType: string;
  status: string;
  providerStatus: string | null;
  maskedRecipientEmail: string;
  reference: string;
  attemptCount: number;
  safeDiagnosticCode: string | null;
  createdAt: string;
  sentAt: string | null;
  canRetry: boolean;
};

export async function listBackupNotifications(actor: Actor | null | undefined) {
  const administrator = requireRole(actor, "ADMIN");
  await requireCurrentAdministrator(administrator);
  const rows = await prisma.backupNotification.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 25,
    select: {
      id: true,
      eventType: true,
      status: true,
      providerStatus: true,
      recipientEmail: true,
      backupJobId: true,
      backupDrillId: true,
      attemptCount: true,
      safeDiagnosticCode: true,
      createdAt: true,
      sentAt: true,
    },
  });
  return rows.map((row): BackupNotificationListItem => ({
    id: row.id,
    eventType: row.eventType,
    status: row.status,
    providerStatus: row.providerStatus,
    maskedRecipientEmail: maskEmail(row.recipientEmail),
    reference: row.backupJobId ?? row.backupDrillId ?? "Schedule",
    attemptCount: row.attemptCount,
    safeDiagnosticCode: row.safeDiagnosticCode,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    canRetry: row.status === "FAILED" || row.status === "RETRY_SCHEDULED",
  }));
}

export async function retryBackupNotification(
  actor: Actor | null | undefined,
  notificationId: string,
): Promise<{ alreadyQueued: boolean }> {
  const administrator = requireRole(actor, "ADMIN");
  await requireCurrentAdministrator(administrator);
  return prisma.$transaction(async (tx) => {
    const row = await tx.backupNotification.findUnique({
      where: { id: notificationId },
      select: { id: true, status: true, recipientEmail: true, eventType: true },
    });
    if (!row) throw new AuthorizationError("Backup notification unavailable");
    if (row.status === "PENDING" || row.status === "PROCESSING") {
      return { alreadyQueued: true };
    }
    if (row.status !== "FAILED" && row.status !== "RETRY_SCHEDULED") {
      throw new AuthorizationError("Backup notification cannot be retried");
    }
    if (await isRecipientSuppressed(tx, row.recipientEmail)) {
      throw new RecipientSuppressedError();
    }
    const updated = await tx.backupNotification.updateMany({
      where: { id: row.id, status: { in: ["FAILED", "RETRY_SCHEDULED"] } },
      data: {
        status: "PENDING",
        nextAttemptAt: new Date(),
        claimToken: null,
        claimExpiresAt: null,
        lastErrorCategory: null,
        safeDiagnosticCode: null,
      },
    });
    if (updated.count !== 1) return { alreadyQueued: true };
    await tx.auditLog.create({
      data: {
        actorUserId: administrator.id,
        action: "backup.notification_retry_requested",
        entityType: "BackupNotification",
        entityId: row.id,
        contextJson: { eventType: row.eventType },
      },
    });
    return { alreadyQueued: false };
  });
}
