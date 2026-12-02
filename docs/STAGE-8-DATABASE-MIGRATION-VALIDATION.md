# STAGE-8 DATABASE MIGRATION VALIDATION

- Accepted production baseline: 22 migrations.
- Local final schema: **31 migrations**.
- Isolated test and E2E databases: all 31 migrations applied successfully.
- Verified local tables include departments, roles/grants/scopes, resource scopes, enrollment notifications, login status, webhook linkage, required badge mappings and monitoring reasons.

## Not completed

- Production-equivalent v1.0.0 clone with representative accounts/classes/badges/credentials/notifications/audit data.
- Migration rehearsal, count/ID/password/login/historical preservation checks, backup and restoration, rollback compatibility.

Do not run this against production without separate authorization and a fresh backup.
