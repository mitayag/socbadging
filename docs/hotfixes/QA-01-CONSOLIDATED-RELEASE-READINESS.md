# QA-01 — Consolidated Integration and Release Readiness

**Status:** QA-01 COMPLETE WITH ADVISORIES — RELEASE READY — NOT DEPLOYED
**Branch:** `hotfix/consolidated-class-academic-catalog`
**Baseline:** v1.1.14 production code `bd0af0e`
**Hotfix commits:** HF-01 `c2b2224`, HF-02 `91e15ed`, HF-03 `c8b0fd6`, HF-04 `23e4383`
**QA-01 base HEAD:** `b31860a`
**Target release:** v1.2.0
**Date:** 2026-12-08
**Production:** https://socbadging.hausoc.org — **not modified**

## 1. Final classification

All four hotfixes pass consolidated validation. Two genuine release blockers introduced by
HF-04 were found and corrected during QA-01:

1. Ordinary Faculty could still create orphaned classes without a centralized Course
   association (ADV-07).
2. Ordinary Faculty could unmap a properly mapped class (ADV-08).

Both are now enforced server-side and covered by unit, integration and browser tests.
No remaining release blockers were found. Accepted advisories are listed in section 5.

## 2. Hotfix acceptance matrix

| Hotfix                                | Result | Consolidated evidence                                                                           |
| ------------------------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| HF-01 — Class lifecycle               | PASS   | HF-01 desktop/mobile E2E, lifecycle integration, issuance-blocked deletion, archive/restore     |
| HF-02 — Academic year validation      | PASS   | HF-02 desktop/mobile E2E, parser unit tests, shared validation                                  |
| HF-03 — Academic period management    | PASS   | HF-03 desktop/mobile E2E, catalog integration, migration rehearsal                              |
| HF-04 — Course association and search | PASS   | HF-04 desktop/mobile E2E, searchable combobox tests, scoped eligibility, proposal authorization |

## 3. Consolidated requirement verification

- **HF-01:** active-only My Classes, separate Archived Classes, restore, deletion only
  without issuance history (ACTIVE/REVOKED/EXPIRED), pending-issuance and concurrency
  protection, archived classes read-only for new issuance, deleted classes excluded from
  selectors, students/enrollments/courses/badges preserved.
- **HF-02:** `2026-2027`, consecutive years, en/em-dash and whitespace normalization,
  invalid values rejected, historical records readable, shared validation consistent.
- **HF-03:** academic years/terms/periods configurable, automatic ending year, duplicate
  prevention, semestral and trimestral calendars, optional Summer, independent current
  periods, atomic designation, centralized selectors, invalid combinations rejected,
  referenced years/terms protected, historical periods readable, no automatic
  archive/delete on period changes.
- **HF-04:** new classes require an authoritative Course; multiple sections/periods reuse
  one Course; searchable selector by code/title/partial/case-insensitive; keyboard and
  mobile behavior; eligible Faculty proposals; unauthorized IDs rejected; approval
  workflow intact; archive/delete does not remove shared Courses or badges.

## 4. Advisory resolution

### ADV-01 — Legacy academic period mapping

- Finding: 29 mapped / 11 unresolved classes in the isolated representative inventory
  (`First` 9, `Automated` 1, `Controlled Acceptance` 1); original text preserved.
- Action: preserved unresolved values; no guessing; new classes cannot use ambiguous
  legacy terms; documented Administrator correction procedure.
- Status: **ACCEPTABLE ADVISORY**.
- Operational impact: unresolved classes remain readable and editable; an Administrator
  assigns a centralized period when the correct mapping is confirmed.

### ADV-02 — Enrollment notification failure

- Finding: three integration assertions referenced older email copy
  (“Activate your student account” / “existing account”) while the application sends
  “Activate Student Account” and “An account already exists…”.
- Action: corrected the test assertions to the actual user-facing copy; no assertion was
  weakened or skipped.
- Verification: first-time/existing enrollment, activation, removal, re-enrollment,
  deduplication, password/activation state and Mailpit delivery all pass.
- Status: **RESOLVED — test-only defect**.
- Operational impact: none.

### ADV-03 — Current academic period configuration

- Finding: the migration deliberately does not set a current period.
- Action: verified zero current-period assignments after migration; independent
  semestral/trimestral designation is covered by HF-03 E2E and atomic integration tests;
  documented post-deployment Administrator configuration.
- Status: **ACCEPTABLE ADVISORY**.
- Operational impact: Administrators must designate current periods after deployment.

### ADV-04 — Monitoring and reporting integration

- Finding: monitoring/dashboard filters and counts were checked against the new class
  lifecycle and academic period fields.
- Action: dashboard/monitoring integration tests and the Stage 8 monitoring E2E pass;
  active/deleted/archived handling and academic year/term filters remain consistent.
- Status: **PASS**.
- Operational impact: none.

### ADV-05 — Historical credential integrity

- Finding: the two pending migrations and the Course mapping backfill must not alter
  credentials.
- Action: full migration rehearsal with 38 issuances (35 ACTIVE, 2 REVOKED, 1 EXPIRED),
  before/after SHA-256 fingerprints identical; mapping run fingerprints also identical.
- Status: **PASS**.
- Operational impact: none.

### ADV-06 — Production legacy Course mapping

- Finding: HF-04 mapping script is opt-in and must be safe.
- Action: dry-run, unique code matching, idempotent re-run (second run applied 0),
  deleted-class preservation, ambiguous preservation, audit logging and no credential
  changes verified on the isolated baseline.
- Status: **PASS — controlled procedure documented**.
- Operational impact: Administrators run the dry run and apply only reviewed mappings;
  the 6ETHACKING procedure is in the deployment plan.

### ADV-07 — Legacy free-text class creation

- Finding: `createClass` still accepted free-text course codes without a Course ID.
- Action: new class creation now requires a valid, active centralized Course for every
  ordinary Faculty path (UI and direct server action). No legacy bypass remains.
- Status: **RESOLVED — release blocker fixed**.
- Operational impact: Faculty must select an existing catalog Course; missing Courses
  must be added by an Administrator first.

### ADV-08 — Explicit Course unmapping

- Finding: Edit Class and Class Settings allowed Faculty to unmap mapped classes.
- Action: mapped classes are locked for Faculty in Edit Class and Class Settings; the
  server rejects unmapping/reassignment by Faculty. Administrators may correct an
  association only when the class has no active assignments or issuance history.
- Status: **RESOLVED — release blocker fixed**.
- Operational impact: Faculty can map legacy classes but cannot remove a required
  association; controlled Administrator correction remains available.

## 5. Remaining accepted advisories

- Unresolved legacy academic periods (11 in the representative inventory) are safely
  preserved and require Administrator review.
- Unresolved/ambiguous legacy Course mappings are preserved; the mapping script is opt-in.
- No current academic period is configured by the migration.
- Pre-existing container/npm security findings are unchanged (no new dependencies).
- The Playwright Firefox build cannot launch in the local macOS sandbox; Chromium
  desktop and iPhone 13 mobile projects pass.
- Two backup operational integration files remain skipped because they require the
  dedicated Docker backup-agent/off-site harness.

## 6. Migration rehearsal

- Baseline schema: 40 migrations (v1.1.14-equivalent).
- Final schema: 42 migrations.
- Applied pending migrations:
  - `20261208120000_hf01_class_soft_delete`
  - `20261208130000_hf03_academic_catalog`
- Representative isolated data: 45 users, 1050 students, 2 student accounts,
  2 departments, 5 courses, 40 classes (39 active / 1 archived), 1023 enrollments,
  1 delegated role assignment, 1 badge definition, 2 versions (including a pending
  proposal), 38 issuances (35 active / 2 revoked / 1 expired), 13 notification
  deliveries, 1619 audit records.
- Before/after existing row counts are identical; only the migration count changes
  40 → 42. No orphaned references, no duplicate normalized Courses, no credential or
  signing-key changes.
- Credential fingerprint (issuances): `6fd1575d…89edb5de` before and after.
- Definition/version/enrollment/user fingerprints unchanged.
- Academic catalog created: 1 year, 2 calendars, 6 terms, 6 periods; 0 current-period
  assignments. Backfill mapped 29 classes; 11 unresolved values preserved.
- Production-compatible AMD64 images built; web health check returned
  `readiness: ready` with database and signer ready; migration image reported
  “No pending migrations”; worker started and completed notification cycles.

## 7. Automated validation

- Unit: **155 files / 1114 tests passed**.
- Integration (isolated MariaDB + isolated Mailpit): **53 files passed, 2 skipped;
  356 tests passed, 11 skipped**.
- Playwright consolidated: **54 passed** (18 hotfix desktop/mobile, 20 legacy integrated
  desktop, 15 auth/admin desktop, 1 monitoring desktop).
- Formatting, ESLint, TypeScript, production build, Prisma validation and migration
  status: passed.
- Evidence: `docs/evidence/hotfixes/QA-01/automated-validation.txt`.

## 8. Container and security validation

- Images built for `linux/amd64`: web 102 MB, runtime-tools/worker/signer 683 MB.
- Web startup against the migrated baseline: `/api/health` → 200, database ready,
  signer ready.
- Migration image: no pending migrations.
- Worker image: started and processed notification cycles.
- Trivy (CRITICAL/HIGH): 1 critical `zlib1g CVE-2023-45853` (`will_not_fix`) — the
  previously accepted baseline advisory — and 16 HIGH OS/base-image findings. No new
  application dependency was introduced; `npm audit --omit=dev` remains the pre-existing
  6 findings (4 moderate, 2 high) in exceljs transitive dependencies. No new
  release-blocking vulnerability was introduced by QA-01.

## 9. Release candidate

- Version: **v1.2.0**
- Release candidate code commit: `5833188`
- Final documentation HEAD: `c35d9bf`
- Branch: `hotfix/consolidated-class-academic-catalog`
- GitHub Quality CI: **success** (run `48074310279`, 2026-12-08)

## 10. Production safety

No production deployment, production database access/modification, production migration,
release tag, staging/ADCMS modification, credential change or signing-key change was
performed. All rehearsals used isolated local databases, containers and Mailpit.
