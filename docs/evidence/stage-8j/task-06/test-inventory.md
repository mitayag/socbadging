# Stage 8 Task 06 — Playwright Test Inventory

**Captured:** 5 December 2026 (local, disposable E2E environment)
**Commands used (listing only, no execution):**

```text
E2E_DATABASE_URL=mysql://root:***@127.0.0.1:3311/badging_stage8_e2e \
TEST_DATABASE_URL=mysql://root:***@127.0.0.1:3311/badging_stage8_test \
E2E_CONFIRM_DISPOSABLE_DATABASE=true npx playwright test --list

PRODUCTION_E2E_AUTHORIZED=true npx playwright test --list \
  --config playwright.production.config.ts
```

## Totals

| Category                        | Tests | Files |
| ------------------------------- | ----: | ----: |
| Local-compatible (auto-run)     |   124 |    22 |
| — Desktop project               |    62 |    22 |
| — Mobile project                |    62 |    22 |
| Production-only (excluded)      |    18 |     3 |
| — Desktop project               |     9 |     3 |
| — Mobile project                |     9 |     3 |
| Total discovered (both configs) |   142 |    25 |

The previous authoritative count of 134 was stale. The current count is **124 local**
plus **18 production-only** discovery entries. Production-only specs are excluded from
the local configuration by `testIgnore: ["production/**"]`.

## Local test files

| File                                     | Tests (2 projects) | Notes                                                   |
| ---------------------------------------- | -----------------: | ------------------------------------------------------- |
| `phase8-open-badges-conformance.spec.ts` |                 16 | Signing, tamper/expiry, outage recovery, batch          |
| `stage8-final-uat.spec.ts`               |                 14 | Authorization, suspension expiry, backup notifications  |
| `student-portal.spec.ts`                 |                 12 | Student wallet, ownership isolation, recovery           |
| `student-import.spec.ts`                 |                  8 | CSV/XLSX import, preview/commit, denial                 |
| `stage8j5-ui-accessibility.spec.ts`      |                  8 | Route/axe/responsive audit (includes `/backups`)        |
| `stage7-shared-badge-library.spec.ts`    |                  8 | Shared badge lifecycle and approval denial              |
| `phase6-regression.spec.ts`              |                  8 | Public lifecycle, revocation, headers/rate limit        |
| `stage8-roles.spec.ts`                   |                  6 | Delegated roles/permissions                             |
| `phase7-notifications-hardening.spec.ts` |                  6 | Notification inspection/retry/scope                     |
| `stage8-student-login.spec.ts`           |                  4 | Staff vs student portals                                |
| `stage8-rich-text.spec.ts`               |                  4 | Rich text and draft lifecycle                           |
| `stage8-departments.spec.ts`             |                  4 | Department CRUD and denial                              |
| `stage6a-sharing.spec.ts`                |                  4 | Public/student sharing metadata                         |
| `password-reset.spec.ts`                 |                  4 | Admin/Faculty reset + portal login                      |
| `dashboard-and-user-menu.spec.ts`        |                  4 | Admin/Faculty dashboards and user menu                  |
| `student-management.spec.ts`             |                  2 | Student account lifecycle                               |
| `student-import-evidence.spec.ts`        |                  2 | Evidence capture; mobile instance intentionally skipped |
| `stage8-monitoring.spec.ts`              |                  2 | Monitoring cards and exports                            |
| `stage8-direct-issuance.spec.ts`         |                  2 | Multi-student direct issuance                           |
| `management-tables.spec.ts`              |                  2 | Classes/roster tables                                   |
| `dashboard-layout.spec.ts`               |                  2 | Width matrix; mobile instance intentionally skipped     |
| `audit-logs.spec.ts`                     |                  2 | Search/filter/pagination and access                     |

## Intentionally skipped tests (2)

| Test                                       | Reason                                                                |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `dashboard-layout.spec.ts` (mobile)        | Width matrix is intentionally executed once from the desktop project. |
| `student-import-evidence.spec.ts` (mobile) | Screenshot evidence is intentionally captured once from desktop.      |

Both are justified, non-security coverage deduplication, and are not counted as passes.

## Backup-dependent tests

| Test                                                                 | Dependency                                           |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| `stage8-final-uat.spec.ts` — backup notification settings/visibility | Disposable compiled backup agent on `127.0.0.1:3200` |
| `stage8j5-ui-accessibility.spec.ts` — admin route audit (`/backups`) | Loads the Backup & Restore interface                 |

The local harness starts `dist/backup-agent/backup-agent.js` (built by
`npm run build:backup-agent`) and wires `BACKUP_AGENT_URL`/`BACKUP_AGENT_TOKEN` into
the disposable web container. The run asserts `Status: ready`.

## Isolated email delivery

No browser test sends external email. Browser flows use synthetic accounts; password
reset flows accept the local "delivery unavailable" state. Mailpit-backed delivery is
covered only by opt-in integration suites
(`backup-notification.mailpit.integration.test.ts`,
`faculty-suspension-expiration.mailpit.integration.test.ts`) that are intentionally
skipped without their operational environment.

## Duplicate/obsolete tests

- The obsolete single-student issuance form expectations in
  `phase8-open-badges-conformance.spec.ts` were corrected to the current multi-student
  checkbox workflow; no duplicate replacement test was added.
- `stage7-evidence` and `student-import-evidence` are retained evidence-capture specs,
  not duplicate functional coverage.
- No test was silently removed from the production-only inventory.

## Production-only inventory

See `production-test-inventory.txt`. Files:

- `e2e/production/stage7-acceptance.spec.ts` (8 discovery entries)
- `e2e/production/stage7-evidence.spec.ts` (2)
- `e2e/production/stageh-acceptance.spec.ts` (8)

Production specs now require `PRODUCTION_E2E_AUTHORIZED=true` and refuse a local base
URL unless `PRODUCTION_E2E_ALLOW_LOCAL=true`. They were **not executed** in Task 06.
