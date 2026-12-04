"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AuthorizationError } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import { retryBackupNotification } from "@/modules/backup/services/backup-notification-query-service";
import { RecipientSuppressedError } from "@/modules/notifications/services/recipient-suppression-core";

const idSchema = z
  .string()
  .trim()
  .min(1)
  .max(191)
  .regex(/^[A-Za-z0-9_-]+$/);

export type RetryBackupNotificationState = { ok: boolean | null; message: string };

export async function retryBackupNotificationAction(
  formData: FormData,
): Promise<RetryBackupNotificationState> {
  if (!(formData instanceof FormData)) throw new TypeError("FormData is required");
  const id = idSchema.safeParse(formData.get("notificationId"));
  if (!id.success) return { ok: false, message: "Backup notification is unavailable." };
  try {
    const result = await retryBackupNotification(await getCurrentActor(), id.data);
    revalidatePath("/notifications");
    return {
      ok: true,
      message: result.alreadyQueued
        ? "Backup notification is already queued."
        : "Backup notification queued for retry.",
    };
  } catch (error) {
    if (error instanceof RecipientSuppressedError || error instanceof AuthorizationError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

export async function retryBackupNotificationFormAction(
  _previousState: RetryBackupNotificationState,
  formData: FormData,
): Promise<RetryBackupNotificationState> {
  return retryBackupNotificationAction(formData);
}
