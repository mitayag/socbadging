import type { BackupNotificationEventType, Prisma, PrismaClient } from "@prisma/client";

import {
  defaultBackupNotificationSettings,
  type BackupNotificationSettingsValues,
} from "./backup-notification-types";

type DatabaseClient =
  | Pick<PrismaClient, "user" | "backupNotificationSettings">
  | Pick<Prisma.TransactionClient, "user" | "backupNotificationSettings">;

export type BackupNotificationConfiguration = BackupNotificationSettingsValues & {
  recipientUserIds: string[];
  persisted: boolean;
};

export type BackupNotificationAdministrator = {
  id: string;
  name: string;
  email: string;
};

export function parseRecipientUserIds(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter((item): item is string => typeof item === "string" && item.trim().length > 0),
    ),
  ];
}

export async function activeAdministrators(
  db: DatabaseClient,
): Promise<BackupNotificationAdministrator[]> {
  return db.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function loadBackupNotificationConfiguration(
  db: DatabaseClient,
): Promise<BackupNotificationConfiguration> {
  const [settings, administrators] = await Promise.all([
    db.backupNotificationSettings.findUnique({ where: { id: "default" } }),
    activeAdministrators(db),
  ]);
  if (!settings) {
    return {
      ...defaultBackupNotificationSettings,
      recipientUserIds: administrators.map((administrator) => administrator.id),
      persisted: false,
    };
  }
  const activeIds = new Set(administrators.map((administrator) => administrator.id));
  return {
    enabled: settings.enabled,
    notifyOnSuccess: settings.notifyOnSuccess,
    notifyOnFailure: settings.notifyOnFailure,
    notifyOnVerificationFailure: settings.notifyOnVerificationFailure,
    notifyOnStorageWarning: settings.notifyOnStorageWarning,
    notifyOnRestoreDrill: settings.notifyOnRestoreDrill,
    cooldownMinutes: settings.cooldownMinutes,
    recipientUserIds: parseRecipientUserIds(settings.recipientUserIds).filter((id) =>
      activeIds.has(id),
    ),
    persisted: true,
  };
}

export function isBackupNotificationEventEnabled(
  settings: BackupNotificationSettingsValues,
  eventType: BackupNotificationEventType,
): boolean {
  if (!settings.enabled) return false;
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return settings.notifyOnSuccess;
    case "BACKUP_FAILED":
    case "OFFSITE_REPLICATION_FAILED":
    case "SCHEDULE_MISSED":
      return settings.notifyOnFailure;
    case "VERIFICATION_FAILED":
      return settings.notifyOnVerificationFailure;
    case "INSUFFICIENT_STORAGE":
      return settings.notifyOnStorageWarning;
    case "RESTORE_DRILL_PASSED":
    case "RESTORE_DRILL_FAILED":
      return settings.notifyOnRestoreDrill;
  }
}
