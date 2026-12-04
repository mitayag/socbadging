import "server-only";

import { Prisma } from "@prisma/client";

import { requirePermission } from "@/modules/access/services/faculty-permission-service";
import { requireRole } from "@/modules/identity/policies/authorization";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

import {
  activeAdministrators,
  loadBackupNotificationConfiguration,
} from "./backup-notification-settings-core";

export type BackupNotificationSettingsInput = {
  enabled: boolean;
  notifyOnSuccess: boolean;
  notifyOnFailure: boolean;
  notifyOnVerificationFailure: boolean;
  notifyOnStorageWarning: boolean;
  notifyOnRestoreDrill: boolean;
  cooldownMinutes: number;
  recipientUserIds: string[];
};

export async function getBackupNotificationSettings(actor: Actor) {
  requireRole(actor, "ADMIN");
  await requirePermission(actor, "backup.view");
  const [configuration, administrators] = await Promise.all([
    loadBackupNotificationConfiguration(prisma),
    activeAdministrators(prisma),
  ]);
  return {
    ...configuration,
    availableRecipients: administrators,
  };
}

export async function updateBackupNotificationSettings(
  actor: Actor,
  input: BackupNotificationSettingsInput,
) {
  requireRole(actor, "ADMIN");
  await requirePermission(actor, "backup.manage");
  const recipientUserIds = [
    ...new Set(input.recipientUserIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const cooldownMinutes = Math.min(1440, Math.max(5, Math.trunc(input.cooldownMinutes)));
  return prisma.$transaction(async (tx) => {
    const administrators = await activeAdministrators(tx);
    const activeIds = new Set(administrators.map((administrator) => administrator.id));
    if (recipientUserIds.some((id) => !activeIds.has(id))) {
      throw new Error("Backup notification recipients must be active Administrators.");
    }
    if (input.enabled && recipientUserIds.length === 0) {
      throw new Error("Select at least one active Administrator recipient.");
    }
    const values = {
      enabled: input.enabled,
      notifyOnSuccess: input.notifyOnSuccess,
      notifyOnFailure: input.notifyOnFailure,
      notifyOnVerificationFailure: input.notifyOnVerificationFailure,
      notifyOnStorageWarning: input.notifyOnStorageWarning,
      notifyOnRestoreDrill: input.notifyOnRestoreDrill,
      cooldownMinutes,
      recipientUserIds: recipientUserIds as unknown as Prisma.InputJsonValue,
      updatedByUserId: actor.id,
    };
    const settings = await tx.backupNotificationSettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...values },
      update: values,
    });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "backup.notification_settings_updated",
        entityType: "BackupNotificationSettings",
        entityId: settings.id,
        contextJson: {
          enabled: settings.enabled,
          notifyOnSuccess: settings.notifyOnSuccess,
          notifyOnFailure: settings.notifyOnFailure,
          notifyOnVerificationFailure: settings.notifyOnVerificationFailure,
          notifyOnStorageWarning: settings.notifyOnStorageWarning,
          notifyOnRestoreDrill: settings.notifyOnRestoreDrill,
          cooldownMinutes: settings.cooldownMinutes,
          recipientCount: recipientUserIds.length,
        },
      },
    });
    return settings;
  });
}
