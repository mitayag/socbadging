import { describe, expect, it } from "vitest";

import {
  backupNotificationSubject,
  renderBackupNotificationEmail,
} from "./backup-notification-email";
import type { BackupNotificationPayload } from "@/modules/backup/services/backup-notification-types";

function payload(overrides: Partial<BackupNotificationPayload> = {}): BackupNotificationPayload {
  return {
    eventType: "BACKUP_SUCCEEDED",
    occurredAt: "2026-12-04T01:15:00.000Z",
    backupJobId: "job-123",
    backupType: "MANUAL",
    backupStatus: "SUCCEEDED",
    artifactName: "backup-123.enc",
    checksumSha256: "a".repeat(64),
    sizeBytes: "2048",
    verificationStatus: "NOT_VERIFIED",
    recommendedAction: "Verify the backup.",
    ...overrides,
  };
}

describe("backup notification email", () => {
  it("renders the required success subject and institutional timezone", () => {
    const email = renderBackupNotificationEmail({
      recipientName: "Administrator <Admin>",
      payload: payload(),
      portalUrl: "http://127.0.0.1:3000/backups",
      timeZone: "Asia/Manila",
    });
    expect(email.subject).toBe("HAU SOC Badging System – Backup Completed Successfully");
    expect(email.text).toContain("Backup completed successfully");
    expect(email.text).toContain("December 4, 2026");
    expect(email.text).toContain("Artifact: backup-123.enc");
    expect(email.html).toContain("Administrator &lt;Admin&gt;");
    expect(email.html).not.toContain("<Admin>");
  });

  it("renders the failure alert with a safe diagnostic and no raw exception", () => {
    const email = renderBackupNotificationEmail({
      recipientName: "Administrator",
      payload: payload({
        eventType: "BACKUP_FAILED",
        backupStatus: "FAILED",
        verificationStatus: "NOT_VERIFIED",
        failureReason: "The backup operation did not complete successfully.",
      }),
      portalUrl: "https://badging.example.edu/backups",
    });
    expect(email.subject).toBe("HAU SOC Badging System – Backup Failure Alert");
    expect(email.text).toContain("Backup failed");
    expect(email.text).toContain("The backup operation did not complete successfully.");
    expect(email.text).not.toMatch(/stack|trace|srv\//i);
  });

  it("uses isolated-recovery wording for restore drill subjects", () => {
    expect(backupNotificationSubject("RESTORE_DRILL_PASSED")).toBe(
      "HAU SOC Badging System – Isolated Restore Drill Passed",
    );
    expect(backupNotificationSubject("RESTORE_DRILL_FAILED")).toBe(
      "HAU SOC Badging System – Isolated Restore Drill Failed",
    );
    const email = renderBackupNotificationEmail({
      recipientName: "Administrator",
      payload: payload({
        eventType: "RESTORE_DRILL_FAILED",
        drillStatus: "FAILED",
        failureReason: "The isolated restoration drill did not complete successfully.",
      }),
      portalUrl: "https://badging.example.edu/backups",
    });
    expect(email.text).toContain("No production data was restored");
    expect(email.text).toContain("isolated restoration drill");
  });

  it("rejects a non-HTTP portal URL", () => {
    expect(() =>
      renderBackupNotificationEmail({
        recipientName: "Administrator",
        payload: payload(),
        portalUrl: "javascript:alert(1)",
      }),
    ).toThrow("Backup portal URL must be an HTTP or HTTPS URL");
  });
});
