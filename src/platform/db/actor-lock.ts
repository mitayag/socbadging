import { Prisma, type PrismaClient } from "@prisma/client";

import type { Actor } from "@/modules/identity/types";

export class ActorAuthorizationLockError extends Error {
  constructor(message = "Your account is no longer authorized for this action.") {
    super(message);
    this.name = "ActorAuthorizationLockError";
  }
}

export type LockedUserRow = {
  id: string;
  role: string;
  status: string;
  deletedAt: Date | null;
};

export async function lockActiveActor(
  tx: Prisma.TransactionClient | PrismaClient,
  actor: Actor,
): Promise<LockedUserRow> {
  const [row] = await tx.$queryRaw<LockedUserRow[]>(Prisma.sql`
    SELECT id, role, status, deleted_at AS deletedAt
    FROM users
    WHERE id = ${actor.id}
    FOR UPDATE
  `);
  if (!row || row.role !== actor.role || row.status !== "ACTIVE") {
    throw new ActorAuthorizationLockError();
  }
  return row;
}

export async function lockActiveActorAndFacultyTarget(
  tx: Prisma.TransactionClient | PrismaClient,
  actor: Actor,
  targetUserId: string,
): Promise<LockedUserRow> {
  const ids = [...new Set([actor.id, targetUserId])].sort();
  const rows = await tx.$queryRaw<LockedUserRow[]>(Prisma.sql`
    SELECT id, role, status, deleted_at AS deletedAt
    FROM users
    WHERE id IN (${Prisma.join(ids)})
    ORDER BY id
    FOR UPDATE
  `);
  const actorRow = rows.find((row) => row.id === actor.id);
  if (!actorRow || actorRow.role !== actor.role || actorRow.status !== "ACTIVE") {
    throw new ActorAuthorizationLockError();
  }
  const targetRow = rows.find((row) => row.id === targetUserId);
  if (!targetRow || targetRow.role !== "FACULTY" || targetRow.deletedAt !== null) {
    throw new Error("Faculty account not found.");
  }
  return targetRow;
}
