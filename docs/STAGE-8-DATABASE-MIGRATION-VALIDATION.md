# STAGE-8 DATABASE MIGRATION VALIDATION

- Accepted production baseline: 22 migrations.
- Local final schema: **31 migrations**.
- Isolated test and E2E databases: all 31 migrations applied successfully.
- Verified local tables include departments, roles/grants/scopes, resource scopes, enrollment notifications, login status, webhook linkage, required badge mappings and monitoring reasons.

## Completed rehearsal (8J.1)

- Isolated v1.0.0 baseline at `c64038b`, 22 migrations.
- Synthetic populated baseline with genuine signed active/expired/revoked credentials.
- Backup restored and validated in a separate container/database; media checksums match; login works.
- Migrated 22 → 31 in 2 seconds; all record counts, password hashes, relationships and credentials preserved.
- v1.0.0 app read migrated DB for public verification/download/login; restored 22-migration DB also validated.

See `STAGE-8J1-MIGRATION-REHEARSAL-REPORT.md` and `docs/evidence/stage-8j/migration/`.

Do not run this against production without separate authorization and a fresh backup.

## FR-S8-010 schema note

Final local schema is now **35 migrations** (faculty lifecycle, reminder webhook correlation, backup/restore). The previously completed 22→31 rehearsal must be repeated against 22→35 before final acceptance. No production migration was performed.
