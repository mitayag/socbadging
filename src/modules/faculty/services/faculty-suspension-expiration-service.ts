import { Prisma, type PrismaClient } from "@prisma/client";

import { queueFacultyNotification } from "./faculty-notification-queue";

export type FacultySuspensionExpirationResult = {
  expired: boolean;
  historyId?: string;
  notificationId?: string;
  suspensionHistoryId?: string;
};

export type FacultySuspensionExpirationCycleResult = {
  processed: number;
  userIds: string[];
};

export async function expireFacultySuspensionForUser(
  db: PrismaClient,
  userId: string,
  now = new Date(),
  hooks?: { beforeUserLock?: () => Promise<void> },
): Promise<FacultySuspensionExpirationResult> {
  return db.$transaction(async (tx) => {
    if (hooks?.beforeUserLock) await hooks.beforeUserLock();
    const [lockedUser] = await tx.$queryRaw<
      Array<{ id: string; status: string; deletedAt: Date | null }>
    >(Prisma.sql`
      SELECT id, status, deleted_at AS deletedAt
      FROM users
      WHERE id = ${userId} AND role = 'FACULTY'
      FOR UPDATE
    `);
    if (!lockedUser || lockedUser.status !== "SUSPENDED" || lockedUser.deletedAt !== null) {
      return { expired: false };
    }

    const latest = await tx.facultySuspensionHistory.findFirst({
      where: { userId, action: { in: ["SUSPENDED", "REACTIVATED", "EXPIRED"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (!latest || latest.action !== "SUSPENDED" || !latest.expiresAt || latest.expiresAt > now) {
      return { expired: false };
    }

    const profile = await tx.facultyProfile.findUnique({
      where: { userId },
      select: { department: { select: { name: true } } },
    });
    await tx.user.update({
      where: { id: userId },
      data: { status: "ACTIVE", sessionVersion: { increment: 1 } },
    });
    await tx.session.deleteMany({ where: { userId } });
    const history = await tx.facultySuspensionHistory.create({
      data: {
        userId,
        action: "EXPIRED",
        previousStatus: "SUSPENDED",
        newStatus: "ACTIVE",
        reason: "Temporary suspension expired automatically.",
        remarks: `Automatic expiration of suspension ${latest.id}.`,
        effectiveAt: now,
        expiresAt: latest.expiresAt,
        actorUserId: latest.actorUserId,
        createdByScope: "AUTOMATIC_EXPIRATION",
      },
    });
    const notification = await queueFacultyNotification(tx, {
      userId,
      type: "EXPIRED",
      actorUserId: latest.actorUserId,
      dedupeKey: `faculty:expired:${userId}:${latest.id}`,
      departmentName: profile?.department?.name ?? null,
      payload: {
        effectiveAt: now.toISOString(),
        expiresAt: latest.expiresAt.toISOString(),
        suspensionHistoryId: latest.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        action: "faculty.suspension_expired",
        entityType: "User",
        entityId: userId,
        contextJson: {
          historyId: history.id,
          suspensionHistoryId: latest.id,
          notificationId: notification.id,
          expiresAt: latest.expiresAt.toISOString(),
        },
      },
    });
    return {
      expired: true,
      historyId: history.id,
      notificationId: notification.id,
      suspensionHistoryId: latest.id,
    };
  });
}

export async function processFacultySuspensionExpirations(
  db: PrismaClient,
  now = new Date(),
  limit = 20,
): Promise<FacultySuspensionExpirationCycleResult> {
  const candidates = await db.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
    SELECT u.id AS userId
    FROM users u
    INNER JOIN faculty_suspension_history h ON h.id = (
      SELECT h2.id
      FROM faculty_suspension_history h2
      WHERE h2.user_id = u.id
      ORDER BY h2.created_at DESC, h2.id DESC
      LIMIT 1
    )
    WHERE u.role = 'FACULTY'
      AND u.status = 'SUSPENDED'
      AND u.deleted_at IS NULL
      AND h.action = 'SUSPENDED'
      AND h.expires_at IS NOT NULL
      AND h.expires_at <= ${now}
    ORDER BY h.expires_at ASC
    LIMIT ${limit}
  `);
  const userIds: string[] = [];
  for (const candidate of candidates) {
    const result = await expireFacultySuspensionForUser(db, candidate.userId, now);
    if (result.expired) userIds.push(candidate.userId);
  }
  return { processed: userIds.length, userIds };
}
