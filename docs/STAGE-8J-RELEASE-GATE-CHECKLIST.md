# STAGE-8J RELEASE GATE CHECKLIST

| Gate                                                                            | Status                                                 |
| ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 8A–8F functional implementation                                                 | PASS (provisional)                                     |
| 8G required mappings, monitoring, drill-down, reasons, exports, dashboard cards | PASS with reminders outstanding                        |
| 8H shared spacing corrections                                                   | PASS                                                   |
| 8H full route visual/zoom/accessibility evidence                                | BLOCKED                                                |
| 8I complete regression suite                                                    | PASS (957 unit / 268 integration / 122 applicable E2E) |
| Production-equivalent migration rehearsal                                       | BLOCKED                                                |
| Backup/restoration rehearsal                                                    | BLOCKED                                                |
| Account/password/data preservation comparison                                   | BLOCKED                                                |
| Credential pre/post hash/signature comparison                                   | BLOCKED                                                |
| Dependency critical/high remediation                                            | PARTIAL (3 Prisma CLI high remain)                     |
| Privacy Impact Assessment/DPO                                                   | BLOCKED                                                |
| Performance testing                                                             | BLOCKED                                                |
| Formal accessibility testing                                                    | BLOCKED                                                |
| Manuals and release documentation                                               | PARTIAL (local manuals created; screenshots partial)   |
| Production deployment/rollback rehearsal                                        | BLOCKED                                                |
| A12 — Delegated Chairperson suspension and reactivation                         | PASS — Task 01 integration and desktop/mobile UAT      |
| A13 — Program Coordinator authorization correction                              | PASS — Task 01 integration and desktop/mobile UAT      |
| A14 — Explicit suspension history viewing permissions                           | PASS — action/history separation and audit verified    |
| D12 — Program Coordinator desktop and mobile UAT                                | PASS — 10/10 targeted Playwright checks                |
| A15 — Automatic temporary suspension expiration                                 | PASS — Task 02 integration, Mailpit, and worker UAT    |
| C12 — Expiration notification, audit, and session security                      | PASS — system audit, provenance, and concurrency tests |
| B11 — Backup/restore notifications, settings, authorization, retry              | PASS — Task 03 integration, Mailpit, UAT               |
| B12 — Production-compatible backup-agent build                                  | PASS — compiled artifact and Linux checks              |
| B13 — Managed systemd service and restart testing                               | PASS — disposable Linux lifecycle tests                |
| B14 — Production Compose connectivity                                           | PASS — config and container-to-host test               |
| B15 — Backup-agent health endpoint                                              | PASS — auth/readiness/failure tests                    |
| B16 — Off-site destination security and replication integrity                   | PASS — confinement, checksum, retry, and restore tests |
| B17 — Legacy CBC recovery compatibility and controlled GCM conversion           | PASS — synthetic legacy quarantine/conversion tests    |

| D10 — Playwright test maintenance | PASS — 124 local discovered, 122 passed, 2 justified skips, 0 failed (Task 06) |
| D11 — Separation of production-only browser tests | PASS — local `testIgnore`; explicit production authorization required (Task 06) |
| D16 — Complete applicable local browser suite | PASS — desktop 62/62, mobile 60/60 applicable; security regression passed (Task 06) |

**Classification: RELEASE BLOCKED** — Task 01 closes A12/A13/A14/D12 locally (`STAGE-8-TASK-01-FACULTY-AUTHORIZATION-CLOSURE.md`). Task 02 closes A15/C12 locally (`STAGE-8-TASK-02-FACULTY-SUSPENSION-EXPIRATION-CLOSURE.md`). Task 03 closes B11 locally (`STAGE-8-TASK-03-BACKUP-NOTIFICATION-CLOSURE.md`). Task 04 closes B12/B13/B14/B15 locally (`STAGE-8-TASK-04-BACKUP-AGENT-READINESS.md`). Task 05 closes B16/B17 locally (`STAGE-8-TASK-05-OFFSITE-LEGACY-RECOVERY-CLOSURE.md`). Task 06 closes D10/D11/D16 locally (`STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md`). This does not close unrelated release, security, privacy, accessibility, performance, backup, or production gates.
