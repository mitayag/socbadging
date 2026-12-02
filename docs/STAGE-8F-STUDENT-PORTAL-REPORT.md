# STAGE-8F STUDENT PORTAL REPORT (FR-S8-006)

**Work package:** 8F — Separate Student Login Portal and Enrollment Notifications
**Requirement covered here:** FR-S8-006.1–006.5
**Status:** Student login portal implemented and tested. FR-S8-004 enrollment/removal notifications remain to be implemented.
**Local application:** http://127.0.0.1:3000 (healthy, 26 migrations)

## 1. Implementation

- Added `/student/login` with maroon student identity, separate messaging, first-time guidance, forgot-password link and staff sign-in link.
- Staff `/login` retains the blue SOC identity and links to the student portal.
- Both forms post to `/api/auth/login` with an explicit `portal` value. The server rejects a student at the staff portal and staff at the student portal with 403; sessions and rate limiting are unchanged.
- Student activation, recovery and change-password flows redirect to `/student/login`; student portal pages and sign-out redirect to the student entry point.
- Student route proxy now treats `/student/login` as public while preserving activation/recovery public paths and ownership guards.
- Existing accounts, sessions and login history are preserved.

## 2. Tests (actual)

| Gate                                                     | Result                     |
| -------------------------------------------------------- | -------------------------- |
| Format / lint / typecheck                                | PASS                       |
| Unit                                                     | **946 passed / 129 files** |
| Integration                                              | **175 passed / 27 files**  |
| E2E separate portal + boundary denial (desktop + mobile) | **4 passed**               |
| E2E student portal regression (desktop)                  | **6 passed**               |
| Production build                                         | PASS                       |

## 3. Acceptance (FR-S8-006)

| Criterion                                                        | Result |
| ---------------------------------------------------------------- | ------ |
| Distinct maroon/blue portals                                     | PASS   |
| Fields, visibility, forgot-password, guidance, links, responsive | PASS   |
| Server account-type boundaries, no open redirects, rate limiting | PASS   |
| Student routes/email links use student entry                     | PASS   |
| Existing accounts/login history preserved                        | PASS   |

## 4. Screenshots

`docs/evidence/stage-8/8f/student-login-{desktop,mobile}.png`

## 5. Remaining for 8F

FR-S8-004 enrollment/removal notifications (welcome content, first-login decision matrix, activation delivery without plaintext storage, removal notice, durable queue/retries/idempotency/audit) are **not yet implemented**. Release remains blocked until they are completed and validated.
