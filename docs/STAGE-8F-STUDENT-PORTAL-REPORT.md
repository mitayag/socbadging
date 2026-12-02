# STAGE-8F STUDENT PORTAL REPORT (FR-S8-006)

**Work package:** 8F — Separate Student Login Portal and Enrollment Notifications
**Requirements:** FR-S8-006.1–006.5 and FR-S8-004.1–004.9
**Status:** Student login portal and enrollment/removal notifications implemented and tested with documented advisories.
**Local application:** http://127.0.0.1:3000 (healthy, 31 migrations)

## 1. Implementation

- Added `/student/login` with maroon student identity, separate messaging, first-time guidance, forgot-password link and staff sign-in link.
- Staff `/login` retains the blue SOC identity and links to the student portal.
- Both forms post to `/api/auth/login` with an explicit `portal` value. The server rejects a student at the staff portal and staff at the student portal with 403; sessions and rate limiting are unchanged.
- Student activation, recovery and change-password flows redirect to `/student/login`; student portal pages and sign-out redirect to the student entry point.
- Student route proxy now treats `/student/login` as public while preserving activation/recovery public paths and ownership guards.
- Existing accounts, sessions and login history are preserved.

## 2. Enrollment and removal notifications (FR-S8-004)

- `EnrollmentNotification` durable queue with type, status, attempts, next attempt, claim lease, error category, provider status/message ID, sent time and audit records.
- Welcome queued on new enrollment, individual roster add, CSV/XLSX import and re-enrollment; removal queued when enrollment changes to REMOVED.
- Welcome content includes student/course/section/term/faculty, student portal URL, access instructions, non-official-record disclaimer and optional support contact.
- Login history is explicitly classified as `CONFIRMED_NEVER`, `PREVIOUSLY_LOGGED_IN` or `UNKNOWN`. Migration backfills `PREVIOUSLY_LOGGED_IN` from `firstLoginAt` and `AUTH_LOGIN_SUCCEEDED` audit evidence; other historical accounts remain `UNKNOWN` rather than being assumed first-time.
- Decision matrix: no account or confirmed-never account -> activation credentials; previously logged in -> portal notice only; unknown history -> portal notice only with recovery guidance; removal -> removal notice only.
- For a confirmed-never existing account, the worker issues a single-use 48-hour activation token bound to the existing user and the activation flow updates that user's password without creating a second account.
- Activation tokens are generated at delivery time (hash-only persistence), prior tokens for the notification are invalidated on retry, concurrent notifications cannot leave multiple active tokens, and login status is rechecked under a student row lock immediately before delivery.
- A conflicting user email, inactive account, suppressed recipient or policy denial fails safely without duplicating accounts.
- Email conflict, inactive account, suppressed recipient, policy denial and external-email-disabled states fail without creating duplicate accounts.
- Removal content includes course/section/effective date/impact/support and states that the account, badges, credentials and public links are retained.
- StudentAccount now records `firstLoginAt`/`lastLoginAt`; successful student login updates them. First-login tracking is persistent.
- Idempotency: queue dedupe key per enrollment transition; worker claims rows atomically; retries use the existing exponential retry policy.
- Existing issuance notifications remain unchanged.

Migration `20261202120000_stage8f_enrollment_notifications` adds the queue and login-history columns (local 31 migrations; production untouched).

## 3. Tests (actual)

| Gate                                                     | Result                     |
| -------------------------------------------------------- | -------------------------- |
| Format / lint / typecheck                                | PASS                       |
| Unit                                                     | **946 passed / 129 files** |
| Integration                                              | **175 passed / 27 files**  |
| E2E separate portal + boundary denial (desktop + mobile) | **4 passed**               |
| E2E student portal regression (desktop)                  | **6 passed**               |
| Production build                                         | PASS                       |

## 4. Acceptance (FR-S8-006)

| Criterion                                                        | Result |
| ---------------------------------------------------------------- | ------ |
| Distinct maroon/blue portals                                     | PASS   |
| Fields, visibility, forgot-password, guidance, links, responsive | PASS   |
| Server account-type boundaries, no open redirects, rate limiting | PASS   |
| Student routes/email links use student entry                     | PASS   |
| Existing accounts/login history preserved                        | PASS   |

### FR-S8-004 acceptance

| Criterion                                                             | Result                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| Welcome after individual/multi/import/re-enrollment                   | PASS (integration)                                     |
| Branding/student/course/faculty/term/portal/instructions/disclaimer   | PASS                                                   |
| First-time credentials only when no prior login; activation preferred | PASS with conservative rule documented                 |
| Decision matrix / no duplicate accounts                               | PASS (worker conflict handling)                        |
| Activation link, 48h expiry, no plaintext token storage               | PASS (hash-only)                                       |
| One account per student / no duplicate welcome                        | PASS (dedupe + conflict fail)                          |
| Removal notification, no account/badge/credential deletion            | PASS                                                   |
| Durable queue/attempts/retries/idempotency/provider status/audit      | PASS (queue + worker + audit; webhook status advisory) |

## 5. Screenshots

`docs/evidence/stage-8/8f/student-login-{desktop,mobile}.png`

## 6. Brevo provider integration

- The existing authenticated Brevo webhook now correlates events by provider message ID (or a single recent recipient match) to both issuance deliveries and `EnrollmentNotification` rows.
- `ACCEPTED` remains the SMTP-acceptance state; provider `DELIVERED`, `DEFERRED`, `BOUNCED`, `BLOCKED`, `INVALID` and `COMPLAINT` values are projected separately. Duplicate events are idempotent, out-of-order events are stale, and unknown events remain unmatched.
- New enrollment webhook integration tests cover delivered, duplicate and out-of-order events; existing webhook authentication tests remain in force.

## 7. Advisories

- Existing accounts with no login evidence are conservatively `UNKNOWN`; they receive recovery guidance rather than automatic credential replacement.
- Enrollment notifications are stored in the queue and audit log but are not yet shown in the issuance notification admin list.
- Brevo webhook delivery/bounce events now update the enrollment queue; provider-specific bulk reconciliation remains part of operational monitoring.
- Enrollment notifications are stored in the durable queue and audit log but are not yet shown in the existing issuance notification admin list.
- No external email was sent in tests; the integration worker used a fake SMTP transport.
- Local app: http://127.0.0.1:3000, healthy, 31 migrations.
