# Stage 8 Task 06 — Playwright Correction and Browser Test Infrastructure Closure

**Date:** 5 December 2026
**Branch:** `feature/stage-8-release-2`
**Base commit:** `3cfb256`
**Target release:** v1.1.0
**Scope:** D10 (Playwright maintenance), D11 (production-only separation), D16 (complete applicable browser suite)
**Classification:** **TASK 06 PASSED**

No production access, deployment, migration, external email, primary-database reset,
push, merge, or tag occurred. All work was performed against disposable local services.

## 1. Executive result

| Metric                                  | Result                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------- |
| Local tests discovered                  | 124 (22 files, 62 desktop + 62 mobile)                                      |
| Local tests executed                    | 122                                                                         |
| Passed                                  | 122                                                                         |
| Failed                                  | 0                                                                           |
| Skipped (justified)                     | 2                                                                           |
| Flaky (passed only on retry)            | 0                                                                           |
| Production-only tests excluded          | 18 (3 files)                                                                |
| Local suite duration                    | 16.7 min (1006 s wall clock incl. build/startup)                            |
| Desktop result                          | 62 passed / 0 failed / 0 skipped                                            |
| Mobile result                           | 60 passed / 0 failed / 2 intentionally skipped                              |
| Backup agent readiness during run       | `ready` (dependencies/storage ready; off-site not configured)               |
| Security browser regression             | Passed (no weakened assertions)                                             |
| Unit tests                              | 132 files / 957 tests passed (19.66 s)                                      |
| MariaDB integration tests               | 38 files passed / 4 opt-in skipped; 268 tests passed / 13 skipped (33.35 s) |
| Production build                        | Passed                                                                      |
| Local migrations (primary / E2E / test) | 39 / 39 / 39                                                                |

## 2. Initial inventory and failure analysis

The previous authoritative count of 134 was stale. `npx playwright test --list`
against the corrected configuration now reports **124 local tests in 22 files** and
**18 production-only discovery entries in 3 files** (`142` total across both configs).
See `docs/evidence/stage-8j/task-06/test-inventory.md`.

A full local run before correction produced:

- 124 executed entries: **97 passed, 16 failed, 2 skipped, 9 did not run** (16.5 min).
- 9 “did not run” entries were serial-describe dependants aborted after earlier failures.

Confirmed causes (each reproduced, not assumed):

| Category                      | Evidence                                                                                  | Root cause                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stale selectors               | `.faculty-result-meta` no longer exists; `DataTable` now renders `.dashboard-record-meta` | Audit/student tables changed component                                                                                                               |
| Stale accessible names        | User menu button had no accessible name on mobile (identity text hidden)                  | Missing `aria-label`; desktop passed, mobile failed                                                                                                  |
| Positional/ambiguous selector | `.stat-grid` resolved to 2 elements on the admin dashboard                                | Monitoring cards reuse the class                                                                                                                     |
| Obsolete workflow             | Phase 8 tests used the removed single-student “Student” select and “Issue Badge”          | Multi-student checkbox UI replaced it                                                                                                                |
| Outdated portal expectation   | Password-reset signed students in at `/login`                                             | Separate `/student/login` portal                                                                                                                     |
| Stale share labels            | “Add certification to LinkedIn profile” / “Share on LinkedIn”                             | Current labels are “Add to LinkedIn Profile” / “LinkedIn”                                                                                            |
| Cross-project fixture leak    | Mobile stage 7 saw “Approve & Publish” for Faculty                                        | `stage8-roles` assigned a SCHOOL-scoped review role to the shared E2E Faculty and never cleaned up; its audit row also broke the mobile audit filter |
| Cold dev compilation          | First class-issued hit waited >30 s                                                       | `next dev` compiles routes on first request                                                                                                          |
| Production specs in local run | `e2e/production/**` was selected by the local config                                      | Missing `testIgnore`                                                                                                                                 |
| Orphaned disposable service   | `hau-phase8-e2e-web` survived the run                                                     | Playwright force-killed the webServer before its signal handler ran                                                                                  |
| External 600 s bound          | 16 accumulated failure timeouts + dev compile + production specs                          | Bound, not a hang                                                                                                                                    |

## 3. Infrastructure corrections

1. **Local/production separation (D11).** `playwright.config.ts` now sets
   `testIgnore: ["production/**"]`. Local discovery dropped from 142 to 124.
2. **Production authorization guard.** `playwright.production.config.ts` refuses to load
   unless `PRODUCTION_E2E_AUTHORIZED=true`, and refuses a localhost base URL unless
   `PRODUCTION_E2E_ALLOW_LOCAL=true`. Production tests were not executed.
3. **Documented commands.** Added `test:e2e:local`, `test:e2e:desktop`,
   `test:e2e:mobile`, `test:e2e:production`, `test:e2e:production:smoke`, and
   `test:e2e:production:acceptance`, plus `pretest:e2e`/`pretest:e2e:local` that build
   the disposable backup agent.
4. **Deterministic teardown.** Added `e2e/global-teardown.ts` and wired
   `globalTeardown`. It removes the disposable web container, signer metadata, and the
   temporary signing/passphrase directory even when Playwright force-kills the server.
5. **Disposable backup agent.** The E2E server now builds/starts the compiled agent on
   `127.0.0.1:3200` with a synthetic token and passphrase, wires
   `BACKUP_AGENT_URL`/`BACKUP_AGENT_TOKEN` into the web container, and asserts readiness.
6. **Scoped timeout.** The signing conformance describe keeps a 120 s timeout (cold dev
   compile + signer outage), without raising global timeouts. The default remains 30 s.
7. **Reporter/output isolation.** Local HTML reports write to `test-results/local-html`
   and artifacts to `test-results/local`.

## 4. Selector and expectation corrections (no weakened assertions)

- `e2e/audit-logs.spec.ts`, `e2e/student-management.spec.ts`: `.faculty-result-meta` →
  `.dashboard-record-meta` (current `DataTable`/`RecordPagination` contract).
- `e2e/dashboard-layout.spec.ts`: role-scoped summary region
  (`Dashboard summary` / `Badge summary`) instead of an ambiguous `.stat-grid`.
- `e2e/dashboard-and-user-menu.spec.ts`: accessible user-menu trigger names.
- `src/components/layout/user-menu.tsx`: added
  `aria-label="Open user menu for <name>"`, fixing the real mobile accessibility defect;
  unit tests updated accordingly.
- `e2e/stage6a-sharing.spec.ts`: current “Add to LinkedIn Profile”, “LinkedIn”,
  “Facebook”, “X” labels.
- `e2e/password-reset.spec.ts`: students now authenticate through `/student/login` with
  “Sign In to Student Portal”; post-reset redirects updated to `/student/login`.
- `e2e/phase8-open-badges-conformance.spec.ts`: migrated to the current multi-student
  checkbox workflow (`Issue 1 Badge`), reloads after the signer-outage attempt to
  recover deterministically, and keeps the fail-closed and no-commit assertions.
- `e2e/stage8-roles.spec.ts`: `afterAll` removes the delegated role, assignments,
  created faculty account, sessions, and the audit rows created by the suite, removing
  cross-project leakage.

Assertions were updated to current semantics; none were removed to force a pass.

## 5. Local vs production execution commands

```text
# Local regression (both viewports)
E2E_CONFIRM_DISPOSABLE_DATABASE=true \
E2E_DATABASE_URL=mysql://<user>:<pass>@127.0.0.1:3311/badging_stage8_e2e \
TEST_DATABASE_URL=mysql://<user>:<pass>@127.0.0.1:3311/badging_stage8_test \
npm run test:e2e:local

# Desktop only / mobile only
npm run test:e2e:desktop
npm run test:e2e:mobile

# Production smoke (explicit authorization, no local default)
PRODUCTION_E2E_AUTHORIZED=true STAGEH_BASE_URL=https://<approved-host> \
  npm run test:e2e:production:smoke

# Production acceptance (explicit authorization + credentials)
PRODUCTION_E2E_AUTHORIZED=true STAGEH_BASE_URL=https://<approved-host> \
STAGEH_CREDENTIALS_FILE=<operator-supplied-file> \
  npm run test:e2e:production:acceptance
```

## 6. Test isolation and reliability

- Dedicated disposable E2E database `badging_stage8_e2e` (39 migrations), separate from
  integration `badging_stage8_test`; the harness refuses identical URLs.
- Global setup truncates only the disposable E2E schema and seeds synthetic accounts.
- `E2E_CONFIRM_DISPOSABLE_DATABASE=true` is mandatory.
- `workers: 1`, `fullyParallel: false`; the process-global rate limiter is reset before
  every test.
- Cross-file role/audit leakage removed.
- Global teardown removes containers, metadata, and temporary secrets; no persistent
  E2E database connections or orphaned containers remained after verification.
- No primary development database (`hau-soc-badging-db-1`, port 3307) was reset.

## 7. Browser warning classification

| Warning                                                         | Count | Classification                                  | Evidence                                                                                                                                                                              |
| --------------------------------------------------------------- | ----: | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `The destination stream errored while writing data`             |     7 | Harmless development-only / test-infrastructure | Logged once between passing tests when Playwright navigates or closes a context mid-RSC-stream; no assertion or user-facing error.                                                    |
| React hydration diff with `style={{caret-color:"transparent"}}` |     1 | Test-infrastructure artifact                    | Playwright screenshot caret hiding injects this inline style (`node_modules/playwright-core/lib/coreBundle.js:21121-21129`) and restores it after capture. Not an application defect. |

No warning was globally suppressed. Both are recorded in
`docs/evidence/stage-8j/task-06/console-warnings.txt`.

## 8. Timeout and performance correction

The prior “600 s timeout” was an external bound, not a Playwright setting. The time was
consumed by accumulated 30 s selector waits, one cold-compile wait, included production
specs, and serial aborts. After correction the suite completes deterministically in
**16.7 minutes** with zero retries. A bound of **at least 1200 s** is recommended for
this dev-server suite. The default per-test timeout remains 30 s; only the signing
conformance file uses 120 s.

## 9. Required regression coverage (all passed)

Authentication/logout; Administrator/Faculty/Student dashboards; separate Student
Portal; Faculty Management; Student Management; Department Management; Roles and
permissions; course/class management; Student import/enrollment; Badge Library and
approval; badge creation/version adoption; individual and multi-student issuance;
credential viewing/verification; monitoring/reminders; Faculty onboarding; suspension
and reactivation; automatic suspension expiration; Backup & Restore; backup
notifications; audit logs; responsive desktop and mobile layouts.

## 10. Mandatory security browser regression (all passed)

- Unauthorized route denial (role redirects/404s).
- Student credential ownership isolation and staff API denial.
- Faculty department/account scope and explicit delegated permissions.
- Confidential suspension history protection.
- Session revocation after suspension.
- Administrator-imposed suspension protection.
- Backup access restrictions (`/backups` denies Faculty).
- Backup download reauthentication remains covered by the Task 04/05 integration
  suites (eight download-authorization tests), not weakened or removed.

No security assertion was relaxed.

## 11. Backup agent readiness during testing

The compiled agent (`dist/backup-agent/backup-agent.js`) ran on the disposable
`127.0.0.1:3200` with a synthetic token/passphrase and was wired into the E2E web
container. `/backups` reported `Reachable: yes · Status: ready`; the assertion passed
in both viewports (`stage8-final-uat.spec.ts`). Manual backup execution, download
reauthentication, and agent-unavailability semantics remain covered by the Task 04/05
integration and operational suites; no production agent was started.

## 12. Quality gates

| Gate                       | Result                                                                      |
| -------------------------- | --------------------------------------------------------------------------- |
| `npm run format`           | PASS                                                                        |
| `npm run lint`             | PASS                                                                        |
| `npm run typecheck`        | PASS                                                                        |
| `npm test`                 | 132 files / 957 tests PASS (19.66 s)                                        |
| `npm run test:integration` | 38 files passed / 4 opt-in skipped; 268 tests passed / 13 skipped (33.35 s) |
| `npm run build`            | PASS                                                                        |
| Local `/api/health`        | HTTP 200, `readiness: ready`, database ready, signer ready                  |

The local worker container was restart-looping and reported a stale notification
heartbeat (`notifications.status = degraded`). Readiness remained `ok`; this is a
pre-existing local Compose worker condition unrelated to the browser suite and does not
affect Task 06 scope.

## 13. Migrations and environment

- Primary local database: 39 applied.
- Disposable E2E database: 39 applied.
- Disposable integration database: 39 applied.
- Production: 22 (recorded; not contacted or migrated).

## 14. Remaining defects and limitations

1. Production-only browser acceptance (18 discovery entries) was intentionally not
   executed; it requires operator authorization and an approved production host.
2. The four opt-in operational/Mailpit integration suites remain gated by their
   disposable-environment flags (already validated in Tasks 03–05).
3. The local Compose worker restart loop and stale notification heartbeat require
   separate local-environment attention; they are not a Task 06 browser failure.
4. React dev overlay diagnostics remain visible by design; they were classified, not
   suppressed.

## 15. Checklist disposition

| Checklist item                                    | Status   | Basis                                                                                                                             |
| ------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| D10 — Playwright test maintenance                 | **PASS** | Stale selectors, names, portals, and workflows corrected; full local suite green.                                                 |
| D11 — Separation of production-only browser tests | **PASS** | `testIgnore` excludes production specs; production config requires explicit authorization; production tests not executed locally. |
| D16 — Complete applicable Playwright suite        | **PASS** | 124 discovered, 122 executed and passed, 2 justified skips, 0 failed/flaky/unexecuted.                                            |

**Final classification: TASK 06 PASSED.**

## 16. Evidence

- `docs/evidence/stage-8j/task-06/test-inventory.md`
- `docs/evidence/stage-8j/task-06/local-test-inventory.txt`
- `docs/evidence/stage-8j/task-06/production-test-inventory.txt`
- `docs/evidence/stage-8j/task-06/local-suite-execution.log`
- `docs/evidence/stage-8j/task-06/console-warnings.txt`
- `docs/evidence/stage-8j/task-06/quality-gates.txt`
- `docs/evidence/stage-8j/task-06/backup-agent-ready-desktop.png`
- `docs/evidence/stage-8j/task-06/security-coordinator-authorized-desktop.png`
- `docs/evidence/stage-8j/task-06/admin-dashboard-desktop.png`
- `docs/evidence/stage-8j/task-06/admin-dashboard-mobile.png`

No credentials, production data, or database dumps are included.
