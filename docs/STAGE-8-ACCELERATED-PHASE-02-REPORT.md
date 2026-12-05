# STAGE 8 — ACCELERATED RELEASE PHASE 2 REPORT

**Date:** 5 December 2026  
**Release target:** v1.1.0  
**Branch:** `feature/stage-8-release-2`  
**Baseline commit:** `ad3e24c`  
**Phase status:** **TECHNICALLY READY – OWNER APPROVALS PENDING**  
**Production deployment:** **NOT PERFORMED**  
**Release gate:** **RELEASE BLOCKED** until the owner approvals in this report
are recorded.

### Local release identity

- Source commit: `ad3e24c`
- Runtime image IDs (linux/arm64): web `7a60137768a3`, worker `8ae7b8e46ed8`,
  signer `3dfb920c95c5`, migrate `f9aa672a792d`
- The runtime images were built from the hardened Phase 1 Dockerfile; the
  subsequent Phase 1/2 commits were documentation and evidence only.
- No image rebuild occurred in Phase 2.

## 1. Scope and constraints honored

Phase 2 completed local release-candidate validation, migration rehearsal,
security decision preparation, backup procedure preparation, and privacy
packaging. The following were not performed:

- no production SSH, deployment, migration, restore, or production database
  access;
- no production database reset or destructive local reset;
- no external email delivery;
- no GitHub push, branch merge, or release tag;
- no new product features and no removal of Stage 8 functionality;
- no Dockerfile or Compose runtime changes in Phase 2.

The production migration count remains **22** and was not touched.

## 2. Validation results

| Area                        | Result                                                                                              | Evidence                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Unit tests                  | **957 passed / 132 files**                                                                          | `docs/evidence/stage-8j/accelerated-phase-02/unit-final-rerun.log`  |
| Integration tests           | **268 passed / 13 skipped / 38 files passed + 4 opt-in files skipped**                              | `docs/evidence/stage-8j/accelerated-phase-02/integration-final.log` |
| Skipped-test classification | 13 environment-dependent tests covered by Tasks 02–05 evidence; no mandatory unverified requirement | `docs/evidence/stage-8j/task-02..05/results.json`                   |
| Format                      | PASS                                                                                                | `docs/evidence/stage-8j/accelerated-phase-02/format-final.log`      |
| ESLint                      | PASS, 0 warnings                                                                                    | `docs/evidence/stage-8j/accelerated-phase-02/lint-final.log`        |
| TypeScript                  | PASS                                                                                                | `docs/evidence/stage-8j/accelerated-phase-02/typecheck-final.log`   |
| Production build            | PASS                                                                                                | `docs/evidence/stage-8j/accelerated-phase-02/build-final.log`       |
| Production dependency audit | **0 vulnerabilities**                                                                               | `docs/evidence/stage-8j/accelerated-phase-02/npm-audit-final.json`  |
| Container scans             | Reused Phase 1 four-image scans; no image change in Phase 2                                         | `docs/evidence/stage-8j/accelerated-phase-01/`                      |

Skipped tests were classified as follows: 7 `backup-agent-operational`,
4 `backup-offsite-operational`, 1 `backup-notification.mailpit`, and
1 `faculty-suspension-expiration.mailpit`. These require disposable operational
environments and are covered by the Task 02–05 evidence. They are not silently
treated as passed.

## 3. Migration rehearsal

Rehearsal used an isolated MariaDB container (`s8j-phase2-db`,
`127.0.0.1:3314`) restored from the synthetic 22-migration baseline. No
production data was used.

| Check                                  | Result                                                                                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline migrations                    | 22                                                                                                                                                               |
| Applied migrations                     | 17                                                                                                                                                               |
| Final migrations                       | 39                                                                                                                                                               |
| Migration exit status                  | 0                                                                                                                                                                |
| Duration                               | 2 seconds                                                                                                                                                        |
| Post-migration `prisma migrate status` | Database schema up to date                                                                                                                                       |
| Counts preserved                       | users 2, students 3, departments 1, courses 1, classes 1, enrollments 3, badge definitions 1, versions 1, assignments 1, issuances 3, notifications 3, audits 15 |
| Password hashes                        | All preserved; synthetic admin/faculty password checks true before and after                                                                                     |
| Credential states                      | ACTIVE, EXPIRED, REVOKED all preserved                                                                                                                           |
| Credential fields                      | Canonical JSON, stored JSON, signed JSON, achievement, recipient, issuer, image path, and image hash unchanged                                                   |
| Credential signatures                  | All valid before and after                                                                                                                                       |
| Media                                  | 2 files; hashes unchanged                                                                                                                                        |
| Notification history                   | IDs and timestamps unchanged; no historical replay detected                                                                                                      |
| Relationships                          | Class→course, version→definition, assignment→class, enrollment→class/student all valid                                                                           |
| Prisma model smoke                     | New models/columns queried successfully                                                                                                                          |

Evidence:

- `docs/evidence/stage-8j/accelerated-phase-02/pre-migration.json`
- `docs/evidence/stage-8j/accelerated-phase-02/post-migration.json`
- `docs/evidence/stage-8j/accelerated-phase-02/comparison.json`
- `docs/evidence/stage-8j/accelerated-phase-02/migration.log`
- `docs/evidence/stage-8j/accelerated-phase-02/migration-duration-seconds.txt`
- `docs/evidence/stage-8j/accelerated-phase-02/prisma-model-smoke.log`
- `docs/evidence/stage-8j/accelerated-phase-02/schema-diff.txt`

The Prisma diff against MariaDB reports foreign-key/index ordering differences
only; it reports no missing or extra tables or columns. `prisma migrate status`
reports the schema up to date, and direct Prisma model queries passed. This is
recorded as a MariaDB introspection/ordering artifact, not data drift.

The migration SQL safety scan found no `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`,
`DELETE FROM`, or credential-table `UPDATE`/`DELETE` statements. The only
top-level `UPDATE` statements are additive backfills for `users` and
`student_accounts`; no issued credential row is rewritten.

## 4. Runtime credential verification

An isolated web instance on `127.0.0.1:3400` and signer on `127.0.0.1:3101`
were started against the rehearsal database. Health returned `readiness: ready`
with database and signer ready.

For each of the three credentials (ACTIVE, EXPIRED, REVOKED):

| Check         | Result                                                                |
| ------------- | --------------------------------------------------------------------- |
| Public page   | HTTP 200; status label and public ID present                          |
| Public JSON   | HTTP 200; `application/ld+json`                                       |
| Download      | HTTP 200; byte-equivalent to inline JSON; safe attachment filename    |
| Signature     | Ed25519 RDFC-2022 proof valid                                         |
| Snapshot hash | Canonical hash matches pre-migration snapshot                         |
| PDF           | HTTP 200; `application/pdf`; starts with `%PDF-`; attachment filename |
| Badge image   | HTTP 200; PNG; SHA-256 matches snapshot                               |
| QR            | HTTP 200; PNG                                                         |

Evidence: `docs/evidence/stage-8j/accelerated-phase-02/runtime/credential-http-check.json`
and the captured headers/bodies in the same directory.

## 5. Security decision package

The complete owner matrix is
`docs/STAGE-8-ACCELERATED-PHASE-02-SECURITY-DECISION-MATRIX.md`.

Summary:

- 17 residual findings: **1 Critical / 16 High**;
- all are Debian 12 base-image packages with no fixed version in the scanned
  image;
- runtime analysis found no MiniZip files, no system-libz linkage, Node bundled
  zlib `1.3.1-e00f703`, no `CAP_SYS_ADMIN`, non-root services, no added
  capabilities, and a read-only signer;
- `NoNewPrivs` is currently `0`; `no-new-privileges` and `cap_drop: ALL` are
  recommended defense-in-depth changes before production;
- setuid `mount` is present but cannot use `CAP_SYS_ADMIN`; unused setuid bits
  should be removed where practical;
- backup `tar` links libacl and uses gzip only through the admin-only,
  authenticated, encrypted backup agent; archive validation rejects
  symlink/hardlink entries.

The Critical zlib row (`CVE-2023-45853`) remains **blocking until security
confirmation and owner decision are recorded**. No row is approved by this
report.

## 6. Pre-deployment backup procedure

The production backup procedure is
`docs/STAGE-8-ACCELERATED-PHASE-02-PREDEPLOYMENT-BACKUP-PROCEDURE.md`. It covers
release identity, write quiescence, database/media/signing-key/config backups,
isolated restore verification, go/no-go, migration, post-checks, and rollback.
It was prepared and validated in shape against the isolated rehearsal; it was
**not executed against production**.

## 7. Performance and accessibility

Performance and accessibility evidence was reused, not repeated:

- performance: `docs/STAGE-8J6-PERFORMANCE-REPORT.md` — 1,050 students,
  25 concurrent dashboard requests, local medians, backup/restore drill pass;
- accessibility: `docs/STAGE-8J5-ACCESSIBILITY-ASSESSMENT.md` — 43 routes,
  axe 0 violation instances, keyboard/focus checks.

Limitations and required owner acceptance are recorded in
`docs/STAGE-8-ACCELERATED-PHASE-02-PERFORMANCE-ACCESSIBILITY-DEFERRALS.md`.
Production capacity, 5,000/10,000-student tiers, sustained 50–100 concurrency,
full screen-reader/zoom testing, and formal WCAG conformance were not executed.

## 8. Privacy package

The DPO/owner package is
`docs/STAGE-8-ACCELERATED-PHASE-02-PRIVACY-PACKAGE.md`. It consolidates the
processing inventory, data flows, minimization controls, residual risks,
required institutional decisions, and Phase 2 preservation evidence. It does
not claim DPO approval or legal certification.

## 9. Deferrals and owner decisions

| Item                                     | Status              | Required action                                                  |
| ---------------------------------------- | ------------------- | ---------------------------------------------------------------- |
| 17 container findings                    | Matrix ready        | Owner decision per row; Critical row needs security confirmation |
| Production deployment/migration/rollback | Not executed        | Execute under the backup procedure after approval                |
| Production backup/restore rehearsal      | Procedure ready     | Execute before production migration                              |
| Privacy/DPO approval                     | Package ready       | DPO/owner sign-off                                               |
| Performance capacity evidence            | Local only          | Accept limitation or require capacity testing                    |
| Full screen-reader/zoom accessibility    | Not executed        | Accept deferral or require formal testing                        |
| External email/provider/DPA              | Not executed        | Owner/DPO/vendor decision                                        |
| Production-only Playwright (18 tests)    | Not executed        | Execute with production authorization                            |
| Production account/credential comparison | Local isolated only | Operator pre/post production check                               |

## 10. Final classification

**Phase 2: TECHNICALLY READY – OWNER APPROVALS PENDING.**

The local release candidate passes functional, integration, migration,
credential-integrity, build, and dependency-audit checks. No technical defect
was found in the rehearsed migration or credential paths. Release remains
blocked until the owner records the 17 security decisions, confirms the
Critical zlib runtime analysis, approves the privacy package, accepts or
resolves the performance/accessibility deferrals, and authorizes the production
backup/migration/deployment sequence.

This is not a production deployment approval and does not close the overall
release gate.

## 11. Requirement mapping

- **FR-002:** authorization boundaries revalidated by unit/integration tests.
- **FR-010, FR-011, FR-012:** issuance records preserved across 22→39 migration.
- **FR-013:** public verification page and status labels checked for ACTIVE,
  EXPIRED, and REVOKED.
- **FR-015:** JSON/JSON-LD inline/download byte-equivalence and signature
  verification checked.
- **FR-016:** revoked credential preserved; history not rewritten.
- **FR-020:** audit history preserved; no notification replay.
- **FR-026:** immutable badge versions and issued credential snapshots
  preserved.
- **FR-029:** migration/preservation evidence produced on isolated baseline.
- **Security/privacy NFRs:** dependency audit, runtime hardening analysis,
  privacy package, and backup procedure prepared.
- **Release engineering:** local gates, isolated migration, credential HTTP
  checks, and decision documentation completed.

## 12. Evidence index

`docs/evidence/stage-8j/accelerated-phase-02/`:

- `unit-final.log`, `unit-final-rerun.log`
- `integration-final.log`
- `format-final.log`, `lint-final.log`, `typecheck-final.log`, `build-final.log`
- `npm-audit-final.json`
- `pre-migration.json`, `post-migration.json`, `comparison.json`
- `migration.log`, `migration-duration-seconds.txt`
- `prisma-model-smoke.log`, `schema-diff.txt`
- `runtime-hardening.txt`
- `runtime/credential-http-check.json`, `runtime/credential-http-check.log`
- `runtime/web.log`, `runtime/signer.log`
- `migration-sql/`, `migration-safety-scan.txt`

Related decision documents:

- `docs/STAGE-8-ACCELERATED-PHASE-02-SECURITY-DECISION-MATRIX.md`
- `docs/STAGE-8-ACCELERATED-PHASE-02-PREDEPLOYMENT-BACKUP-PROCEDURE.md`
- `docs/STAGE-8-ACCELERATED-PHASE-02-PERFORMANCE-ACCESSIBILITY-DEFERRALS.md`
- `docs/STAGE-8-ACCELERATED-PHASE-02-PRIVACY-PACKAGE.md`
- `docs/STAGE-8-CONTAINER-RISK-DECISION-REGISTER.md`
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`
