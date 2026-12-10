import type { Prisma } from "@prisma/client";

import { applicationUrlFor } from "@/config/app-url";

export type FacultyNotificationKind =
  "WELCOME" | "ACTIVATION_RESEND" | "SUSPENDED" | "REACTIVATED" | "EXPIRED" | "PASSWORD_RESET";

export async function queueFacultyNotification(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    type: FacultyNotificationKind;
    actorUserId: string;
    dedupeKey: string;
    departmentName?: string | null;
    roleSummary?: string | null;
    payload?: Prisma.InputJsonValue;
    audience?: "FACULTY" | "STAFF";
  },
) {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { name: true, email: true },
  });
  const notification = await tx.facultyNotification.create({
    data: {
      userId: input.userId,
      type: input.type,
      dedupeKey: input.dedupeKey,
      recipientEmail: user.email,
      recipientName: user.name,
      departmentName: input.departmentName ?? null,
      roleSummary: input.roleSummary ?? null,
      payloadJson: input.audience
        ? {
            ...(input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)
              ? (input.payload as Record<string, unknown>)
              : {}),
            audience: input.audience,
          }
        : input.payload,
      createdByUserId: input.actorUserId,
    },
  });
  await tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: "faculty.notification_queued",
      entityType: "FacultyNotification",
      entityId: notification.id,
      contextJson: { userId: input.userId, type: input.type },
    },
  });
  return notification;
}

export function facultyPortalUrl() {
  return applicationUrlFor("/login");
}
