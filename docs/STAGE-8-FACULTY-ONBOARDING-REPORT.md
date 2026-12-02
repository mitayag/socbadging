# STAGE-8 FACULTY ONBOARDING REPORT (FR-S8-010)

**Status:** Implemented and tested with documented advisories.
**Migrations:** 34 local (migration 33 added faculty lifecycle, 34 reminder webhook correlation)

## Implemented

- Faculty creation remains transactional with role/permission delegation and now queues a durable `WELCOME` FacultyNotification.
- New faculty are `CONFIRMED_NEVER`, `mustChangePassword=true`; existing temporary-password workflow retained.
- Worker generates a 48-hour, cryptographically random, hash-only activation token at delivery time; `/faculty/activate/[token]` lets the faculty member establish a permanent password. Activation is single-use, invalidates sibling tokens and revokes sessions.
- Welcome email includes HAU SOC branding, name, email, department, assigned roles, staff portal URL, activation link/expiry and support guidance; plain-text + HTML.
- `ACTIVATION_RESEND` support: authorized resend invalidates prior tokens and generates a new one. Welcome retries do not rotate an existing valid link.
- Faculty Management now displays assigned roles, activation state, first/last successful login and welcome-notice status, with an **Access** action.
- Login updates faculty `firstLoginAt`, `lastLoginAt` and `PREVIOUSLY_LOGGED_IN`; audit evidence is reconciled by migration backfill.
- Existing accounts are not automatically emailed or reset during migration.

## Evidence

- Integration: onboarding welcome queue, worker activation token/email, 48h expiry, activation, password verification, audit.
- Screenshots: `docs/evidence/stage-8j/faculty-lifecycle/{faculty-management-status,welcome-email-mailpit}.png`.
- Mailpit isolated delivery only; no external email.

## Advisories

- Temporary password remains available for compatibility and should be delivered only through an authorized secure channel.
- Brevo provider webhook correlation for FacultyNotification is not yet added; SMTP acceptance is recorded.
- Delegated activation resend currently uses the `faculty.suspend` scope rather than a dedicated resend permission.
