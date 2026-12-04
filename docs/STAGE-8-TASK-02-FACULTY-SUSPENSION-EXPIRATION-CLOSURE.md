# STAGE 8 TASK 02 — FACULTY SUSPENSION EXPIRATION CLOSURE

- **Date:** 4 December 2026
- **Base commit:** `4b84dc97c4b242f60f3226172503fe7a762d4b5c`
- **Requirements:** FR-S8-010, FR-020
- **Classification:** TASK 02 PASSED

## 1. Implemented behavior

Temporary faculty suspensions now expire through one shared, durable service:

- `expireFacultySuspensionForUser` locks the faculty row, re-reads the latest suspension history, and expires only when the latest action is a due `SUSPENDED` record.
- `processFacultySuspensionExpirations` discovers due candidates and runs the same service for each one.
- The existing notification worker delivery cycle runs expiration before faculty notification delivery, so the restoration email can be delivered in the same cycle.
- Staff login and `getCurrentActor` use the same service instead of separate request-time status updates.
- Successful expiration:
  - sets the account to `ACTIVE`;
  - increments `sessionVersion`;
  - deletes all prior sessions;
  - preserves the password hash, account, classes, and issued credentials;
  - creates an `EXPIRED` suspension-history row with previous/new status and expiration provenance;
  - queues exactly one `EXPIRED` notification;
  - writes a system audit record with a null actor.

## 2. Schema and migration

One additive migration was added:

`prisma/migrations/20261204100000_stage8j_task02_suspension_expiration/migration.sql`

It adds:

- `FacultyNotificationType.EXPIRED`
- `FacultySuspensionAction.EXPIRED`

No column, index, historical credential, notification, or suspension-history row was removed or rewritten. Local, test, and disposable E2E databases are at **38 migrations**. The production database remains at **22 migrations** and was not accessed.

## 3. Idempotency and concurrency

- The latest suspension history is authoritative. An indefinite suspension, a future suspension, a later reactivation, a newer replacement suspension, a status-only suspension without history, and a deleted faculty account are not expired.
- User rows are locked with `FOR UPDATE`. A manual reactivation racing expiration wins without producing a duplicate `EXPIRED` row.
- Shared actor locks were added in `src/platform/db/actor-lock.ts`.
- Badge approval now locks and revalidates the actor inside the transaction and locks the badge version row before review.
- Roster add/edit/enrollment now locks and revalidates the actor inside the transaction and rechecks class ownership.
- Deterministic test hooks pause before actor locking, allowing a suspension to commit and proving the protected operation is denied.

## 4. Notification and confidentiality

The worker sends the exact subject:

`HAU SOC Digital Badging System – Account Access Restored`

The email states that the temporary access suspension ended, links to the staff portal, and directs the recipient to the Chairperson, Program Coordinator, or Office of the Dean. It does not include the internal administrative reason or internal remarks.

`INSTITUTIONAL_TIMEZONE` defaults to `Asia/Manila` and is validated as an IANA time zone. The restoration email itself displays no date; time-zone formatting is applied wherever faculty lifecycle dates are displayed.

## 5. Original-suspender provenance assumption

`FacultySuspensionHistory.actorUserId` and `FacultyNotification.createdByUserId` are required foreign keys. The automatic transition therefore records the original suspender as provenance while:

- history `createdByScope` is `AUTOMATIC_EXPIRATION`;
- audit actor is `null`;
- the audit action is `faculty.suspension_expired`;
- the UI renders the history action as `EXPIRED` with the automatic reason.

This avoids nullable-actor schema changes and preserves the original human actor for accountability.

## 6. Files changed

- `prisma/schema.prisma`
- `prisma/migrations/20261204100000_stage8j_task02_suspension_expiration/migration.sql` — new
- `src/modules/faculty/services/faculty-suspension-expiration-service.ts` — new
- `src/modules/faculty/services/faculty-notification-queue.ts` — new
- `src/modules/faculty/services/faculty-notification-service.ts`
- `src/modules/faculty/services/faculty-notification-worker.ts`
- `src/modules/faculty/services/faculty-lifecycle-service.ts`
- `src/modules/notifications/services/delivery-worker.ts`
- `src/modules/notifications/templates/faculty-account-email.ts`
- `src/modules/notifications/templates/template-utils.ts`
- `src/modules/identity/services/current-actor.ts`
- `src/app/api/auth/login/route.ts`
- `src/platform/db/actor-lock.ts` — new
- `src/modules/badge-library/services/badge-library-service.ts`
- `src/modules/rosters/services/roster-service.ts`
- `src/config/env.ts`
- `compose.yaml`
- `.env.example`
- `src/modules/identity/services/current-actor.test.ts`
- `src/modules/notifications/templates/faculty-account-email.test.ts` — new
- `src/modules/faculty/services/faculty-suspension-expiration.integration.test.ts` — new, 22 cases
- `src/modules/faculty/services/faculty-suspension-expiration.mailpit.integration.test.ts` — new
- `e2e/stage8-final-uat.spec.ts`
- `docs/STAGE-8-REQUIREMENTS-TRACEABILITY-MATRIX.md`
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`
- `docs/STAGE-8-TASK-02-FACULTY-SUSPENSION-EXPIRATION-CLOSURE.md`
- `docs/evidence/stage-8j/task-02/results.json`
- `docs/evidence/stage-8j/task-02/*.png`

Unrelated preserved working-tree changes, earlier UAT evidence, operator scripts, and ADCMS were not reverted or deleted.

## 7. Integration acceptance

| Suite                               | Result                                        |
| ----------------------------------- | --------------------------------------------- |
| New expiration integration suite    | **22/22 passed**                              |
| Targeted related integration suites | **6 files / 59 tests passed in 7.22 seconds** |
| Actual Mailpit delivery             | **1/1 passed through the Compose network**    |
| Full unit suite                     | **128 files / 936 tests passed**              |

The 22 expiration cases cover:

1. atomic due-suspension expiration;
2. indefinite suspension preservation;
3. future suspension preservation;
4. later manual reactivation precedence;
5. newer replacement suspension precedence;
6. status-only suspension without history;
7. deleted faculty exclusion;
8. non-faculty exclusion;
9. stale due history on an active account;
10. legacy suspension without an expiration;
11. repeated direct expiration idempotency;
12. due-candidate batch discovery;
13. existing worker-cycle delivery;
14. institutional time-zone date rendering;
15. password preservation and session invalidation;
16. original-suspender provenance and system audit;
17. delegated temporary suspension expiration;
18. expiration versus manual reactivation race;
19. concurrent badge-approval suspension denial;
20. concurrent roster mutation suspension denial;
21. staff-login request-time restoration;
22. staff-login denial before expiry.

The Mailpit test proves actual SMTP delivery, the approved subject, restoration content, and absence of the confidential reason.

## 8. Browser acceptance

Targeted disposable Playwright environment:

| Viewport | Result                         |
| -------- | ------------------------------ |
| Desktop  | **1/1 passed**                 |
| Mobile   | **1/1 passed**                 |
| Total    | **2/2 passed in 50.2 seconds** |

The browser flow suspends a synthetic faculty account with a future expiration, sets the controlled expiration time to the past, starts the existing worker loop, waits for the account to become `ACTIVE`, reloads Faculty Access, verifies the `EXPIRED` history row and automatic reason, and captures desktop/mobile evidence.

Evidence: `automatic-expiration-{desktop,mobile}.png`.

## 9. Verification and runtime

| Check                              | Result                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| Prettier                           | PASS                                                                             |
| ESLint, zero warnings              | PASS                                                                             |
| TypeScript, `tsc --noEmit`         | PASS                                                                             |
| Unit suite                         | **936 passed**                                                                   |
| Targeted integration               | **59 passed**                                                                    |
| Mailpit delivery                   | PASS                                                                             |
| Targeted Playwright desktop/mobile | **2/2 passed**                                                                   |
| Production build, Next.js 16.4.6   | PASS                                                                             |
| Local migration count              | **38**                                                                           |
| Local `/api/health`                | `readiness=ready`; database, signer, notifications ready; worker heartbeat fresh |

The complete Stage 8 regression suite was not repeated. No external email, production access, production migration, deployment, push, merge, or release tag occurred.

## 10. Checklist closure

| Item                                                       | Status   | Evidence                                                                                                           |
| ---------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| A15 — Automatic temporary suspension expiration            | **PASS** | 22-case integration suite, Mailpit delivery, desktop/mobile worker UAT.                                            |
| C12 — Expiration notification, audit, and session security | **PASS** | Worker delivery, system audit with original-suspender provenance, session invalidation, concurrent security tests. |

Machine-readable results and screenshots are under `docs/evidence/stage-8j/task-02/`.
