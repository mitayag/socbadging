# STAGE 8 — ACCELERATED RELEASE PHASE 1 REPORT

**Date:** 5 December 2026  
**Release target:** v1.1.0  
**Baseline commit:** `7ffc2fc` (`test(stage8): complete task 06 playwright closure`)  
**Phase 1 corrective commit:** `d6caa0d` (`fix(stage8): harden container runtime for accelerated phase 1`)  
**Phase status:** **PASSED WITH ADVISORIES**  
**Production deployment:** **NOT PERFORMED**  
**Overall release gate:** **RELEASE BLOCKED** by the unrelated production, privacy, accessibility, performance, backup, and owner-decision gates recorded in `STAGE-8J-RELEASE-GATE-CHECKLIST.md`.

## Scope and constraints honored

Phase 1 performed risk-based local validation and container security remediation only. The following were not performed:

- no production SSH, deployment, migration, or production database access;
- no external email delivery;
- no GitHub push, branch merge, or release tag;
- no destructive database reset;
- no new product features and no removal of any of the eleven Stage 8 functional modifications.

Local corrective commits and local container operations were permitted and used.

## Executed and reused validation

| Area                                                    | Result                                                                                                                                                                                                | Evidence                                                                                |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Task 06 full local Playwright suite                     | Reused: 124 discovered, 122 passed, 2 justified skips, 0 failed, 0 flaky (16.7 min); desktop 62/62 and mobile 60/60 applicable                                                                        | `docs/evidence/stage-8j/task-06/`; `docs/STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md`         |
| Production-only browser inventory                       | Excluded from local execution: 18 tests / 3 files                                                                                                                                                     | `docs/STAGE-8-TASK-06-PLAYWRIGHT-CLOSURE.md`                                            |
| Phase 1 essential browser regression                    | 14/14 passed (desktop and mobile), 1.6 min: admin dashboard, RBAC, Program Coordinator grants, suspension expiration worker, backup notifications, student portal login, student credential isolation | `docs/evidence/stage-8j/accelerated-phase-01/essential-playwright-subset.log`           |
| Unit tests                                              | 957 passed across 132 files                                                                                                                                                                           | Task 06 quality gates                                                                   |
| Integration tests (host, Task 06)                       | 268 passed, 13 opt-in skipped, across 38 files                                                                                                                                                        | `docs/evidence/stage-8j/task-06/`                                                       |
| Integration tests (Phase 1 Docker, rebuilt tools image) | 268 passed, 13 opt-in skipped, 38 files passed and 4 opt-in files skipped; all 42 discovered                                                                                                          | `docs/evidence/stage-8j/accelerated-phase-01/docker-integration-final.log`              |
| Format, ESLint, TypeScript                              | PASS                                                                                                                                                                                                  | Final gate log                                                                          |
| Production build                                        | PASS                                                                                                                                                                                                  | `docs/evidence/stage-8j/accelerated-phase-01/final-build.log`                           |
| Production dependency audit                             | `npm audit --omit=dev`: 0 vulnerabilities (406 production dependencies)                                                                                                                               | `docs/evidence/stage-8j/accelerated-phase-01/npm-audit-final.json`                      |
| Local health and readiness                              | HTTP 200; `readiness: ready`; database ready; worker heartbeat fresh; signer ready; disposable backup agent ready                                                                                     | `docs/evidence/stage-8j/accelerated-phase-01/local-health-with-backup-agent-final.json` |
| Container health                                        | web, signer, worker healthy; migrate completed successfully                                                                                                                                           | `docker compose ps` captured during validation                                          |

### Integration transient failure

One full Docker integration run produced a single MariaDB error 1020 (`Record has changed since last read in table 'credential_status_lists'`) in `status-allocation-service.integration.test.ts`. The isolated rerun passed 8/8, and the subsequent full rerun passed 268 tests with 13 skips. The failed run and the isolated rerun are preserved in:

- `docs/evidence/stage-8j/accelerated-phase-01/docker-integration-run1-transient-failure.log`
- `docs/evidence/stage-8j/accelerated-phase-01/docker-integration-status-allocation-rerun.log`
- `docs/evidence/stage-8j/accelerated-phase-01/docker-integration-final.log`

This is recorded as a transient test-level concurrency failure, not as a passed result. No application defect was identified; the affected test passed in isolation and in the full rerun.

## Container remediation

### Changes applied

- `Dockerfile`:
  - `apt-get upgrade -y` in the dependency and runner stages to pick up current Debian 12 security updates;
  - removal of bundled npm/npx from the runtime tools and runner images;
  - a dedicated `runtime-tools` stage that applies `NODE_OPTIONS=--conditions=react-server` only to runtime services (worker, signer, migrate/seed/bootstrap), while the integration-test image keeps default React resolution.
- `compose.yaml` and `compose.production.yaml`:
  - migrate/seed/bootstrap now build from `runtime-tools`;
  - the integration command invokes the Vitest binary directly because npm is no longer present in the tools image.

### Four-image scan results

| State   | Per image            | Unique Critical+High |
| ------- | -------------------- | -------------------- |
| Initial | 2 Critical / 52 High | 54                   |
| Final   | 1 Critical / 16 High | 17                   |

All four final images (`web`, `worker`, `signer`, `migrate`) have the same residual package set. Every remaining row is a Debian 12 base-image package with no fixed version reported by Trivy. Production `npm audit --omit=dev` is independently clean.

### Residual findings requiring owner decision

The complete current decision set is in `docs/STAGE-8-CONTAINER-RISK-DECISION-REGISTER.md`. Summary:

- **1 Critical:** `CVE-2023-45853`, `zlib1g 1:1.2.13.dfsg-1+deb12u1` (MiniZip only; no fixed version). Phase 1 evidence found no MiniZip files and confirmed Node is not linked to system zlib. Owner/security confirmation of runtime-not-applicable is still mandatory.
- **16 High:** `CVE-2026-53613` (util-linux package family), `CVE-2026-41992` (gzip), `CVE-2026-54369` (libacl1), `CVE-2026-16742` (libsystemd0/libudev1), `CVE-2025-69720` (libtinfo6/ncurses), and `CVE-2026-9538` (perl-base). All have no fixed Debian package in the scanned base image.

No exception, acceptance, or waiver is recorded by this report. The owner must respond per row using the required format in the risk register.

## Migration and data state

- Local repository migrations: **39**.
- Production database: **not accessed, not migrated, not reset**. The previously recorded production migration count remains untouched.
- Local migration execution used only the local development database and local test database.

## Deferred or not executed

- Production-only Playwright tests (18 tests / 3 files) were not executed.
- Production deployment, production migration, production rollback rehearsal, external email delivery, GitHub push, branch merge, and release tagging were not performed.
- Privacy/DPO sign-off, formal accessibility testing, performance testing, production backup/restore rehearsal, and account/credential production comparison remain open release gates.

## Classification

**Phase 1: PASSED WITH ADVISORIES.** Functional and browser validation is green, the production build is green, dependency audit is clean, and local health is fully ready. Container hardening removed most Critical/High findings, but 17 residual base-image rows have no fixed version and require explicit owner decisions. The overall v1.1.0 release remains **RELEASE BLOCKED** pending those decisions and the unrelated production, privacy, accessibility, performance, and backup gates.

## Requirement mapping

- **D10, D11, D16:** browser maintenance, production-only separation, and complete applicable local browser suite (Task 06 reused and Phase 1 essential subset executed).
- **FR-S8-001, FR-S8-006, FR-S8-007, FR-S8-008, FR-S8-009, FR-S8-010, FR-S8-011, FR-020:** essential browser flows exercised in the Phase 1 subset.
- **Release engineering / dependency security:** container base-image remediation, four-image rescan, production dependency audit, and release-gate documentation.

## Evidence index

`docs/evidence/stage-8j/accelerated-phase-01/`:

- `initial-trivy-{web,worker,signer,migrate}.json`
- `initial-summary.json`
- `final-trivy-{web,worker,signer,migrate}.json`
- `final-summary.json`
- `docker-integration-final.log`
- `docker-integration-run1-transient-failure.log`
- `docker-integration-status-allocation-rerun.log`
- `essential-playwright-subset.log`
- `npm-audit-initial.json`
- `npm-audit-final.json`
- `local-health-final.json`
- `local-health-with-backup-agent-final.json`
- `backup-agent-health-final.json`
- `final-gates.log`
- `final-build.log`
