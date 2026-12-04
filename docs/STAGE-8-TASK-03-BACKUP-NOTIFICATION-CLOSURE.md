# STAGE 8 TASK 03 — BACKUP NOTIFICATION CLOSURE

- **Date:** 4 December 2026
- **Base commit:** `393bbe2`
- **Requirements:** FR-020; Stage 8J Task 03 acceptance criteria
- **Classification:** TASK 03 PASSED

## 1. Implemented behavior

Backup and restore-drill outcomes now produce durable, Administrator-authorized email alerts without changing the recorded backup result:

- manual and scheduled backup success;
- manual and scheduled backup failure;
- backup verification failure;
- off-site replication failure while the local backup remains successful;
- insufficient backup storage;
- missed scheduled run;
- isolated restore-drill pass and fail.

Alerts are queued after the backup state is persisted. Queue failures are audited separately and never convert a successful backup into a failed backup. The existing notification worker processes backup alerts after the backup schedule cycle, using the existing claim, retry, suppression, recipient-policy and SMTP infrastructure.

The backup agent now reports `offsiteReplicationFailed` when the off-site copy cannot be confirmed. The local encrypted backup is still returned as successful, and the web application records the off-site failure and queues the corresponding alert.

## 2. Settings and recipient authorization

`/backups` includes a Backup Notifications panel with:

- global enable/disable;
- success, failure, verification-failure, storage-warning and restore-drill toggles;
- repeated-alert cooldown in minutes, clamped to 5–1440;
- active Administrator recipient checkboxes.

Only active Administrator accounts can be selected. Enabled settings require at least one recipient. The worker revalidates the event toggle, the current Administrator role/status, the current recipient selection, recipient suppression, and the delivery policy before sending.

When no settings row exists, notifications default to enabled for all currently active Administrators. A persisted settings row is authoritative for selected recipients.

## 3. Durable processing and deduplication

`backup_notifications` is the durable queue. Each row stores the recipient, event type, safe payload, subject, dedupe key, attempts, claim lease, SMTP acceptance, provider status and safe diagnostic code.

Deduplication:

- success and failure alerts are keyed to the backup job;
- drill alerts are keyed to the restore drill;
- missed-schedule alerts are keyed to the scheduled run time;
- verification, off-site and storage alerts use a cooldown bucket in addition to the event scope.

Repeated queue attempts are idempotent. Expired `PROCESSING` claims are recovered. Transient SMTP failures use the existing bounded retry policy; permanent failures become visible `FAILED` rows with a safe diagnostic code. Administrators can retry failed or retry-scheduled alerts from `/notifications`. Provider webhook events are correlated back to backup notifications and update the recorded provider status.

## 4. Email content and confidentiality

Subjects:

- `HAU SOC Badging System – Backup Completed Successfully`
- `HAU SOC Badging System – Backup Failure Alert`
- `HAU SOC Badging System – Isolated Restore Drill Passed`
- `HAU SOC Badging System – Isolated Restore Drill Failed`

Emails include accessible HTML and plain text, institutional timezone formatting, operational status, artifact reference, checksum, size, verification state, safe failure description and a recommended action. They exclude secrets, internal filesystem paths, database dumps, attachments, raw stack traces and personal student records. Restore-drill failure records use a fixed sanitized result instead of the raw agent error.

## 5. Schema and migration

One additive migration was added:

`prisma/migrations/20261204120000_stage8j_task03_backup_notifications/migration.sql`

It adds:

- `BackupVerificationStatus` and `BackupNotificationEventType`;
- `backup_jobs.verification_status`;
- `backup_notification_settings`;
- `backup_notifications`;
- `notification_delivery_events.backup_notification_id` and its index.

No existing backup, notification, credential, audit or user row was removed or rewritten. Local development, integration and disposable E2E databases are at **39 migrations**. The production database remains at **22 migrations** and was not accessed.

## 6. Assumptions and boundaries

- A missed schedule is detected after a 60-minute grace period. The alert is queued and the schedule is advanced; no catch-up backup is run automatically.
- A notification delivery failure does not alter the backup job status or artifact.
- A queued alert revalidated after notifications are disabled is retained as a failed notification with `NOTIFICATION_DISABLED` rather than being silently deleted.
- The product is not labeled “Open Badges certified.”
- No production access, production migration, external email, deployment, push, merge or tag occurred.

## 7. Files changed

- `prisma/schema.prisma`
- `prisma/migrations/20261204120000_stage8j_task03_backup_notifications/migration.sql` — new
- `scripts/backup-agent.ts`
- `src/modules/backup/services/backup-service.ts`
- `src/modules/backup/services/backup-worker.ts`
- `src/modules/backup/services/backup-notification-types.ts` — new
- `src/modules/backup/services/backup-notification-settings-core.ts` — new
- `src/modules/backup/services/backup-notification-settings-service.ts` — new
- `src/modules/backup/services/backup-notification-queue.ts` — new
- `src/modules/backup/services/backup-notification-worker.ts` — new
- `src/modules/backup/services/backup-notification-query-service.ts` — new
- `src/modules/notifications/templates/backup-notification-email.ts` — new
- `src/modules/notifications/templates/template-utils.ts`
- `src/modules/notifications/services/delivery-worker.ts`
- `src/modules/notifications/services/notification-delivery-event-service.ts`
- `src/modules/audit/services/audit-log-service.ts`
- `src/app/backups/page.tsx`
- `src/app/backups/actions.ts`
- `src/app/notifications/page.tsx`
- `src/app/notifications/page.test.tsx`
- `src/app/notifications/backup-actions.ts` — new
- `src/components/notifications/backup-notification-list.tsx` — new
- `src/components/notifications/retry-backup-notification-form.tsx` — new
- `src/app/globals.css`
- `src/modules/backup/services/backup-notification.integration.test.ts` — new, 22 cases
- `src/modules/backup/services/backup-notification.mailpit.integration.test.ts` — new
- `src/modules/notifications/templates/backup-notification-email.test.ts` — new, 4 cases
- `e2e/stage8-final-uat.spec.ts`
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`
- `docs/STAGE-8-TASK-03-BACKUP-NOTIFICATION-CLOSURE.md`
- `docs/evidence/stage-8j/task-03/results.json`
- `docs/evidence/stage-8j/task-03/*.png`

Unrelated preserved working-tree changes, earlier UAT evidence, operator scripts, and ADCMS were not reverted or deleted.

## 8. Verification

| Check                               | Result                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| Prettier                            | PASS                                                                             |
| ESLint, zero warnings               | PASS                                                                             |
| TypeScript, `tsc --noEmit`          | PASS                                                                             |
| Full unit suite                     | **129 files / 940 tests passed**                                                 |
| New backup notification integration | **22/22 passed**                                                                 |
| Targeted existing integration       | **2 files / 11 tests passed**                                                    |
| Actual Mailpit SMTP delivery        | **1/1 passed**                                                                   |
| Targeted Playwright desktop         | **1/1 passed**                                                                   |
| Targeted Playwright mobile          | **1/1 passed**                                                                   |
| Production build, Next.js 16.4.6    | PASS                                                                             |
| Local migration count               | **39**                                                                           |
| Local `/api/health`                 | `readiness=ready`; database, signer, notifications ready; worker heartbeat fresh |

The new integration suite covers default settings, recipient authorization, persistence, audit, all event types, event toggles, dedupe, cooldown, worker delivery, retry, expired-claim recovery, recipient revalidation, suppression, disabled-after-queue behavior, visibility, retry authorization, provider correlation, scheduled success, missed schedule, and safe failure classification.

## 9. Checklist closure

| Item                                                                                                  | Status   | Evidence                                                                                            |
| ----------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| B11 — Backup and restore notification events, settings, recipient authorization, retry and visibility | **PASS** | 22-case integration suite, Mailpit delivery, desktop/mobile Playwright settings and visibility UAT. |

Machine-readable results and screenshots are under `docs/evidence/stage-8j/task-03/`.
