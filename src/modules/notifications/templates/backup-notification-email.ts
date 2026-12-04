import type { BackupNotificationEventType } from "@prisma/client";

import type { BackupNotificationPayload } from "@/modules/backup/services/backup-notification-types";

import { emailShell, escapeHtml, formatDateTime, safePublicUrl } from "./template-utils";
import type { RenderedEmail } from "./template-utils";

const successSubject = "HAU SOC Badging System – Backup Completed Successfully";
const failureSubject = "HAU SOC Badging System – Backup Failure Alert";
const drillPassedSubject = "HAU SOC Badging System – Isolated Restore Drill Passed";
const drillFailedSubject = "HAU SOC Badging System – Isolated Restore Drill Failed";

export function backupNotificationSubject(eventType: BackupNotificationEventType): string {
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return successSubject;
    case "RESTORE_DRILL_PASSED":
      return drillPassedSubject;
    case "RESTORE_DRILL_FAILED":
      return drillFailedSubject;
    default:
      return failureSubject;
  }
}

function eventTitle(eventType: BackupNotificationEventType): string {
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return "Backup completed successfully";
    case "BACKUP_FAILED":
      return "Backup failed";
    case "VERIFICATION_FAILED":
      return "Backup verification failed";
    case "OFFSITE_REPLICATION_FAILED":
      return "Off-site replication could not be confirmed";
    case "INSUFFICIENT_STORAGE":
      return "Insufficient backup storage";
    case "SCHEDULE_MISSED":
      return "Scheduled backup was missed";
    case "RESTORE_DRILL_PASSED":
      return "Isolated restore drill passed";
    case "RESTORE_DRILL_FAILED":
      return "Isolated restore drill failed";
  }
}

function eventSummary(eventType: BackupNotificationEventType): string {
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return "The encrypted backup completed. Review the verification status before relying on the artifact for recovery.";
    case "BACKUP_FAILED":
      return "The backup operation did not complete. Review the safe failure description and the backup job history.";
    case "VERIFICATION_FAILED":
      return "The encrypted backup could not be verified. Treat this artifact as unavailable for recovery until a new backup succeeds.";
    case "OFFSITE_REPLICATION_FAILED":
      return "The local encrypted backup completed, but the off-site replication copy could not be confirmed.";
    case "INSUFFICIENT_STORAGE":
      return "The backup agent reported insufficient storage capacity and did not complete the backup.";
    case "SCHEDULE_MISSED":
      return "A scheduled backup did not run within the configured grace period. The schedule was advanced to its next run.";
    case "RESTORE_DRILL_PASSED":
      return "An isolated restoration drill completed successfully. No production data was restored.";
    case "RESTORE_DRILL_FAILED":
      return "An isolated restoration drill did not complete successfully. No production data was restored.";
  }
}

function recommendedAction(eventType: BackupNotificationEventType): string {
  switch (eventType) {
    case "BACKUP_SUCCEEDED":
      return "Verify the backup from the Backup & Restore page and retain the result for recovery evidence.";
    case "BACKUP_FAILED":
      return "Review the backup job and agent logs, correct the cause, and run a new backup.";
    case "VERIFICATION_FAILED":
      return "Create a new backup. If verification continues to fail, contact the platform administrator.";
    case "OFFSITE_REPLICATION_FAILED":
      return "Check the off-site storage target and backup agent logs. The local encrypted backup remains available.";
    case "INSUFFICIENT_STORAGE":
      return "Free or expand backup storage capacity, then run a new backup.";
    case "SCHEDULE_MISSED":
      return "Review the notification worker and backup schedule, then confirm the next scheduled run.";
    case "RESTORE_DRILL_PASSED":
      return "Record the successful drill outcome and keep the backup artifact for the retention period.";
    case "RESTORE_DRILL_FAILED":
      return "Review the drill result and agent logs, then repeat the drill with a verified backup artifact.";
  }
}

function optionalDate(value: string | undefined, timeZone: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : formatDateTime(parsed, timeZone);
}

function formattedSize(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0
    ? `${new Intl.NumberFormat("en-US").format(parsed)} bytes`
    : null;
}

function safeText(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 2000) : null;
}

export function renderBackupNotificationEmail(input: {
  recipientName: string;
  payload: BackupNotificationPayload;
  portalUrl: string;
  timeZone?: string;
}): RenderedEmail {
  const portal = safePublicUrl(input.portalUrl);
  if (!portal) throw new Error("Backup portal URL must be an HTTP or HTTPS URL");
  const timeZone = input.timeZone ?? "UTC";
  const title = eventTitle(input.payload.eventType);
  const summary = eventSummary(input.payload.eventType);
  const action =
    safeText(input.payload.recommendedAction) ?? recommendedAction(input.payload.eventType);
  const details: Array<[string, string]> = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value) details.push([label, value]);
  };
  add("Occurred", optionalDate(input.payload.occurredAt, timeZone));
  add("Backup type", input.payload.backupType);
  add("Backup status", input.payload.backupStatus);
  add("Job reference", input.payload.backupJobId);
  add("Drill reference", input.payload.backupDrillId);
  add("Artifact", input.payload.artifactName);
  add("SHA-256 checksum", input.payload.checksumSha256);
  add("Artifact size", formattedSize(input.payload.sizeBytes));
  add("Verification", input.payload.verificationStatus);
  add("Drill result", input.payload.drillStatus);
  add("Finished", optionalDate(input.payload.finishedAt, timeZone));
  add("Scheduled for", optionalDate(input.payload.scheduledFor, timeZone));
  add("Next scheduled run", optionalDate(input.payload.nextRunAt, timeZone));
  add("Interval", input.payload.intervalHours ? `${input.payload.intervalHours} hour(s)` : null);
  add("Failure detail", safeText(input.payload.failureReason));

  const textDetails = details.map(([label, value]) => `${label}: ${value}`).join("\n");
  const htmlDetails = details
    .map(
      ([label, value]) =>
        `<dt style="font-weight:700">${escapeHtml(label)}</dt><dd style="margin:0 0 8px">${escapeHtml(value)}</dd>`,
    )
    .join("");
  return {
    subject: backupNotificationSubject(input.payload.eventType),
    text: `Dear ${input.recipientName},\n\n${title}.\n\n${summary}\n\n${textDetails}\n\nRecommended action: ${action}\n\nBackup & Restore: ${portal}\n\nThis is an automated operational notification from the HAU SOC Badging System.\n\nSchool of Computing\nHoly Angel University`,
    html: emailShell(
      `<h1 style="font-size:24px">${escapeHtml(title)}</h1><p>Dear ${escapeHtml(input.recipientName)},</p><p>${escapeHtml(summary)}</p><dl>${htmlDetails}</dl><p><strong>Recommended action:</strong> ${escapeHtml(action)}</p><p><a href="${escapeHtml(portal)}">Open Backup &amp; Restore</a></p><p>This is an automated operational notification from the HAU SOC Badging System.</p><p>School of Computing<br />Holy Angel University</p>`,
    ),
  };
}
