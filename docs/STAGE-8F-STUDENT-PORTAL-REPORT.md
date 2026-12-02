# STAGE-8F STUDENT PORTAL REPORT (FR-S8-006)

**Work package:** 8F — Separate Student Login Portal and Enrollment Notifications
**Requirements:** FR-S8-006.1–006.5 and FR-S8-004.1–004.9
**Status:** Student login portal and enrollment/removal notifications implemented and tested with documented advisories.
**Local application:** http://127.0.0.1:3000 (healthy, 27 migrations)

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
- First-time decision: when no student account exists, the worker generates a 48-hour activation token at send time, stores only its SHA-256 hash, invalidates prior activation tokens and emails the activation link. If an account already exists (including an account that has never logged in), a portal notice is sent without issuing new credentials. A conflicting user email fails safely for manual review.
- Email conflict, inactive account, suppressed recipient, policy denial and external-email-disabled states fail without creating duplicate accounts.
- Removal content includes course/section/effective date/impact/support and states that the account, badges, credentials and public links are retained.
- StudentAccount now records `firstLoginAt`/`lastLoginAt`; successful student login updates them. First-login tracking is persistent.
- Idempotency: queue dedupe key per enrollment transition; worker claims rows atomically; retries use the existing exponential retry policy.
- Existing issuance notifications remain unchanged.

Migration `20261202120000_stage8f_enrollment_notifications` adds the queue and login-history columns (local 27 migrations; production untouched).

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

## 6. Advisories

- First-time credentials are issued only when no student account exists. An existing account with no recorded login receives a portal notice without a new activation credential; this is the conservative interpretation of the owner decision.
- Enrollment notification provider status records SMTP acceptance. Brevo delivery/bounce webhooks are not yet mapped to this new queue type.
- Enrollment notifications are stored in the durable queue and audit log but are not yet shown in the existing issuance notification admin list.
- No external email was sent in tests; the integration worker used a fake SMTP transport.
- Local app: http://127.0.0.1:3000, healthy, 27 migrations.
