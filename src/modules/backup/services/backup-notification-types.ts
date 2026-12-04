import type { BackupNotificationEventType } from "@prisma/client";

export type BackupNotificationPayload = {
  eventType: BackupNotificationEventType;
  occurredAt: string;
  backupJobId?: string;
  backupDrillId?: string;
  backupType?: string;
  backupStatus?: string;
  artifactName?: string;
  checksumSha256?: string;
  sizeBytes?: string;
  verificationStatus?: string;
  drillStatus?: string;
  failureReason?: string;
  recommendedAction?: string;
  scheduledFor?: string;
  nextRunAt?: string;
  intervalHours?: number;
  finishedAt?: string;
};

export type BackupNotificationSettingsValues = {
  enabled: boolean;
  notifyOnSuccess: boolean;
  notifyOnFailure: boolean;
  notifyOnVerificationFailure: boolean;
  notifyOnStorageWarning: boolean;
  notifyOnRestoreDrill: boolean;
  cooldownMinutes: number;
};

export const defaultBackupNotificationSettings: BackupNotificationSettingsValues = {
  enabled: true,
  notifyOnSuccess: true,
  notifyOnFailure: true,
  notifyOnVerificationFailure: true,
  notifyOnStorageWarning: true,
  notifyOnRestoreDrill: true,
  cooldownMinutes: 60,
};
