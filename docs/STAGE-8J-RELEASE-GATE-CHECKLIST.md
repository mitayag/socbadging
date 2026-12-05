# STAGE-8J RELEASE GATE CHECKLIST

| Gate                                                                            | Status                                                                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 8A–8F functional implementation                                                 | PASS (provisional)                                                                                                                    |
| 8G required mappings, monitoring, drill-down, reasons, exports, dashboard cards | PASS with reminders outstanding                                                                                                       |
| 8H shared spacing corrections                                                   | PASS                                                                                                                                  |
| 8H full route visual/zoom/accessibility evidence                                | BLOCKED                                                                                                                               |
| 8I complete regression suite                                                    | PASS (957 unit / 268 integration / 122 applicable E2E)                                                                                |
| Production-equivalent migration rehearsal                                       | PASS (local isolated 22→39; production execution pending)                                                                             |
| Backup/restoration rehearsal                                                    | PARTIAL — pre-deployment procedure ready; production rehearsal pending                                                                |
| Account/password/data preservation comparison                                   | PASS (local isolated; production comparison remains an operator pre/post check)                                                       |
| Credential pre/post hash/signature comparison                                   | PASS (local isolated; all three credential states preserved)                                                                          |
| Dependency critical/high remediation                                            | PARTIAL — production `npm audit --omit=dev` 0; container base-image advisories remain (1 Critical / 16 High unique, no fixed version) |
| Privacy Impact Assessment/DPO                                                   | PACKAGE READY — DPO/owner approval pending                                                                                            |
| Performance testing                                                             | PARTIAL — local benchmark reused; capacity tiers pending owner acceptance                                                             |
| Formal accessibility testing                                                    | PARTIAL — axe 0 violations; screen-reader/zoom pass pending                                                                           |
| Manuals and release documentation                                               | PARTIAL (local manuals created; screenshots partial)                                                                                  |
| Production deployment/rollback rehearsal                                        | BLOCKED — not executed; backup procedure ready                                                                                        |
| A12 — Delegated Chairperson suspension and reactivation                         | PASS — Task 01 integration and desktop/mobile UAT                                                                                     |
| A13 — Program Coordinator authorization correction                              | PASS — Task 01 integration and desktop/mobile UAT                                                                                     |
| A14 — Explicit suspension history viewing permissions                           | PASS — action/history separation and audit verified                                                                                   |
| D12 — Program Coordinator desktop and mobile UAT                                | PASS — 10/10 targeted Playwright checks                                                                                               |
| A15 — Automatic temporary suspension expiration                                 | PASS — Task 02 integration, Mailpit, and worker UAT                                                                                   |
| C12 — Expiration notification, audit, and session security                      | PASS — system audit, provenance, and concurrency tests                                                                                |
| B11 — Backup/restore notifications, settings, authorization, retry              | PASS — Task 03 integration, Mailpit, UAT                                                                                              |
| B12 — Production-compatible backup-agent build                                  | PASS — compiled artifact and Linux checks                                                                                             |
| B13 — Managed systemd service and restart testing                               | PASS — disposable Linux lifecycle tests                                                                                               |
| B14 — Production Compose connectivity                                           | PASS — config and container-to-host test                                                                                              |
| B15 — Backup-agent health endpoint                                              | PASS — auth/readiness/failure tests                                                                                                   |
| B16 — Off-site destination security and replication integrity                   | PASS — confinement, checksum, retry, and restore tests                                                                                |
| B17 — Legacy CBC recovery compatibility and controlled GCM conversion           | PASS — synthetic legacy quarantine/conversion tests                                                                                   |

| D10 — Playwright test maintenance | PASS — 124 local discovered, 122 passed, 2 justified skips, 0 failed (Task 06) |
| D11 — Separation of production-only browser tests | PASS — local `testIgnore`; explicit production authorization required (Task 06) |
| D16 — Complete applicable local browser suite | PASS — desktop 62/62, mobile 60/60 applicable; security regression passed (Task 06) |
| Phase 1 — Container remediation and four-image rescan | PASS WITH ADVISORIES — 54 unique Critical+High reduced to 17; all remaining rows are Debian base-image packages with no fixed version; owner decisions pending |
| Phase 1 — Essential browser regression | PASS — 14/14 desktop+mobile essential flows in 1.6 min |
| Phase 1 — Consolidated local validation | PASS — format, lint, typecheck, 957 unit (reused Task 06), 268 integration (Phase 1 Docker rerun), production build, `/api/health` ready with disposable backup agent |
| Phase 2 — Isolated migration 22→39 | PASS — 17 migrations, 2s, counts/hashes/signatures/media preserved, no notification replay |
| Phase 2 — Credential HTTP checks | PASS — ACTIVE/EXPIRED/REVOKED page, JSON, download, PDF, image, QR; signatures valid |
| Phase 2 — Security decision matrix | READY — 17 rows analyzed; owner decisions pending; Critical zlib needs security confirmation |
| Phase 2 — Pre-deployment backup procedure | READY — production execution pending |
| Phase 2 — Privacy package | READY — DPO/owner review pending |
| Phase 2 — Final local gates | PASS — format, lint, typecheck, 957 unit, 268 integration, build, audit 0 |

**Production classification: PRODUCTION ACCEPTED WITH ADVISORIES — v1.1.0 (5 December 2026).** The System Owner confirmed Security, DPO and IT approvals and the previously recorded owner decisions; production migration and deployment were authorized and completed. Acceptance does not waive the unresolved advisories below. Task 01 closes A12/A13/A14/D12 locally (`STAGE-8-TASK-01-FACULTY-AUTHORIZATION-CLOSURE.md`). Task 02 closes A15/C12 locally (`STAGE-8-TASK-02-FACULTY-SUSPENSION-EXPIRATION-CLOSURE.md`). Task 03 closes B11 locally (`STAGE-8-TASK-03-BACKUP-NOTIFICATION-CLOSURE.md`). Task 04 closes B12/B13/B14/B15 locally (`STAGE-8-TASK-04-BACKUP-AGENT-READINESS.md`). Task 05 closes B16/B17 locally (`STAGE-8-TASK-05-OFFSITE-LEGACY-RECOVERY-CLOSURE.md`). Task 06 closes D10/D11/D16 locally (`STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md`). Accelerated Phase 1 completed the risk-based browser regression, container remediation, four-image rescan, and consolidated local validation (`STAGE-8-ACCELERATED-PHASE-01-REPORT.md`). Accelerated Phase 2 completed the isolated 22→39 migration rehearsal, credential-integrity checks, local gates, and the security/backup/privacy decision packages (`STAGE-8-ACCELERATED-PHASE-02-REPORT.md`). Production v1.1.0 deployed on `badging-server` from host commit `4dfe326` (runtime images built from `b73dfbd`), migrations **22 → 39**, with web, database, signer, worker and backup agent healthy. Data reconciliation and historical credential signature verification passed. Remaining advisories: 1 Critical / 16 High base-image findings (no new AMD64 findings), off-site backup destination not configured, automatic backup scheduling disabled pending approved off-site/retention/escrow, and deferred performance/accessibility coverage. See `docs/STAGE-8-V1.1.0-PRODUCTION-DEPLOYMENT-AND-ACCEPTANCE.md`.

## v1.1.1 responsive sidebar hotfix (5 December 2026)

| Item                                                    | Result                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Shared sidebar/navigation root cause                    | Grid `align-content: stretch` plus `flex: 1` stretched nav rows to 87–124px             |
| Local responsive matrix                                 | PASS — 141/141 assertions across 1920→320px for Admin, Faculty and Student              |
| Production responsive matrix                            | PASS — 32/32 assertions on the deployed Admin interface                                 |
| Targeted unit tests / format / lint / typecheck / build | PASS                                                                                    |
| GitHub CI                                               | PASS (`aca9b7b`)                                                                        |
| Production deployment                                   | PASS — web-only image `v1.1.1-aca9b7b`; DB/signer/worker/backup agent untouched         |
| Migrations                                              | 39 (unchanged; no schema change)                                                        |
| Existing records / credentials                          | Preserved; four pre-existing credentials byte-for-byte unchanged and signature-verified |
| Release                                                 | Tag `v1.1.1`; GitHub release published                                                  |

**v1.1.1 classification: PRODUCTION ACCEPTED WITH ADVISORIES — v1.1.1.** The
v1.1.0 advisories remain: off-site backup destination not configured, automatic
backup scheduling disabled, and the accepted base-image findings. Authenticated
production Faculty/Student screenshots remain pending institutional test-account
credentials; Admin production screenshots and local role coverage are recorded in
`docs/STAGE-8-V1.1.1-RESPONSIVE-SIDEBAR-HOTFIX.md`.
