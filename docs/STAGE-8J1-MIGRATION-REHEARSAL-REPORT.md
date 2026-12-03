# STAGE-8J.1 MIGRATION REHEARSAL REPORT

**Result: PASSED**
**Baseline:** v1.0.0 tag → application commit `c64038b5caaccb0b378609d33de487e1e82a17d1`, 22 migrations.
**Final schema:** 31 migrations.
**Environment:** isolated worktree `/tmp/s8j-baseline`, isolated MariaDB container `s8j-baseline-db` (port 3310) on `s8j-baseline-net`, isolated media `/tmp/s8j-baseline-storage`, separate signer key, synthetic data only.

## Execution

- Baseline migrations applied: **22**.
- Populated synthetic baseline: 2 users (Admin/Faculty), 1 department, 1 course, 1 class, 3 students/enrollments, 1 approved badge definition/version, 1 assignment, 3 genuine signed credentials (active, expired, revoked), 3 notification deliveries and audit history.
- Credentials were issued through the baseline signing workflow using an isolated Ed25519 signer; no unsigned substitutes.
- Backup: `mariadb-dump` + media archive + protected signing key; checksums recorded.
- Restored backup into separate container/database `s8j-restore-db` / `s8j_restore`; counts, media and login validated.
- Migration: `prisma migrate deploy` from 22 → **31** in **2 seconds**, exit 0, no warnings/errors.
- Post-migration application: current Stage 8 image started against migrated database; public verification/download endpoints returned 200. Signer/worker health was not fully ready in that isolated app launch, but database readiness and public credential reads succeeded.
- Database health after migration: database ready; counts/relationships preserved.

## Data reconciliation

All baseline counts preserved: users 2, departments 1, courses 1, classes 1, students 3, enrollments 3, badge definitions 1, versions 1, assignments 1, issuances 3, notification deliveries 3, audit logs 15. No unintended loss/modification.

Password hash digests unchanged; known synthetic password authenticates. Relationships class→course, faculty→department, version→definition, assignment→template all preserved.

## Backup / restoration

- Backup files: `docs/evidence/stage-8j/migration/backup/` (`s8j-baseline.sql.gz`, `s8j-media.tar.gz`, checksums).
- Restoration: PASS — 22 migrations, same record counts, media checksums match, login validated. Restored audit count became 16 because the restoration login test added a new audit record (expected additive).
- Signing private key kept outside Git in `/tmp/s8j-protected-signing-key.json` (mode 600).

## Rollback

- v1.0.0 application against migrated database: public credential page 200, download 200, synthetic Admin login returned `{"ok":true,"role":"ADMIN","redirectTo":"/dashboard"}`.
- Coordinated restoration: v1.0.0 application against restored 22-migration database works (page 200, login valid).
- Application rollback does **not** reverse migrations; coordinated DB/media restore is required. Records written after migration would be lost unless separately preserved.

## Evidence

- `docs/evidence/stage-8j/migration/pre-migration.json`
- `docs/evidence/stage-8j/migration/post-migration.json`
- `docs/evidence/stage-8j/migration/comparison.json`
- `docs/evidence/stage-8j/migration/migration.log`
- `docs/evidence/stage-8j/migration/migration-inventory.json`
- `docs/evidence/stage-8j/migration/restore-check.json`
- `docs/evidence/stage-8j/migration/rollback.json`
- `docs/evidence/stage-8j/migration/post-health.json`

## Final 8J.8 update — 22 → 35 migrations

- Restored the protected v1.0.0 synthetic baseline (22 migrations) into `s8j_final_baseline`.
- Added legacy edge records: INACTIVE faculty with prior login evidence, SUSPENDED faculty, ACTIVE faculty with no login.
- Applied 13 additive migrations to final **35** in **2 seconds**, exit 0.
- Preserved counts: users 5, departments 1, courses 1, classes 1, students 3, enrollments 3, badge definitions 1, versions 1, assignments 1, issuances 3, notifications 3, audit logs 16.
- Preserved legacy account statuses; INACTIVE with last-login/audit backfilled to PREVIOUSLY_LOGGED_IN; SUSPENDED/ACTIVE-no-login stayed UNKNOWN; **0 faculty welcome notifications and 0 activation tokens** created for existing accounts.
- Passwords unchanged; relationships preserved.
- Final stack ready: DB, web, signer, worker all ready; new synthetic issuance and isolated notification passed.
- Rollback: v1.0.0 app read final-35 migrated DB for public page/download/Admin login; full rollback still requires coordinated database/media restoration.
- Evidence: `docs/evidence/stage-8j/final-migration/`.
