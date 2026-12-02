# STAGE-8J.4 MANUAL REMINDERS REPORT

**Manual reminders classification: STAGE 8J.4 PASSED**
**Local:** http://127.0.0.1:3000 · **Migrations:** 32

## Implemented

- New `monitoring.remind` permission in the existing RBAC catalogue; Admin bypass, delegated Faculty require it, standard Faculty/students denied.
- Reminder selection in `/monitoring` with per-row **Remind** and multi-select checkboxes; review page `/monitoring/remind` groups requirements per faculty.
- Confirmation page shows recipient count, names, emails, course/section/term/period/badge, issued vs enrolled, deadline and email preview. Cancel/confirm actions.
- `MonitoringReminder` durable queue with dedupe key, 24-hour requirement bucket, status, attempts, claim lease, provider status/ID, sent timestamp and audit records.
- Worker integration reuses the existing delivery cycle, SMTP transport, recipient policy, suppression and retry policy; Brevo/SMTP acceptance is stored separately from provider delivery.
- Professional reminder template includes course/section/term/period/badge/deadline/coverage, authenticated class link and support; it excludes student names, IDs, assessment results and non-issuance reasons.
- Automated reminders remain disabled; only explicitly confirmed manual sends are queued.

## Evidence

- Integration: admin preview/queue/dedupe/send; email content excludes student details; audit identifies sender; standard faculty denied.
- E2E: 18 Stage 8 tests pass; monitoring UI exercises reminder selection without regressions.
- Actual screenshot: `docs/evidence/stage-8j/reminders/reminder-review-desktop.png` (synthetic local data).
- Local notification delivery uses isolated Mailpit; no external email.

## Advisories

- Delegated-faculty scoped reminder and out-of-scope denial are enforced by `monitoring.remind` + monitoring report scope but were not separately automated in this pass.
- Multi-faculty grouping is implemented by recipient but not separately fixture-tested.
- Brevo provider webhook correlation is not yet extended to `MonitoringReminder`; SMTP acceptance is recorded.
