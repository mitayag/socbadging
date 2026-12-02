# STAGE-8 PRODUCTION ROLLBACK PLAN

Application rollback does **not** reverse database migrations automatically.

- Restore the pre-deployment database backup into a separate instance and validate it.
- Repoint the application to the restored database only after integrity checks.
- Revert application containers to the prior release image.
- Confirm signing keys, media, notification worker and public URLs.
- Preserve Stage 8-created records for forensic reconciliation if a partial migration occurred.
- Document the exact migration boundary; do not run down-migrations blindly.

## 8J rehearsal result

v1.0.0 application read the migrated database for public credential page/download and Admin login (PASS). A coordinated restore of the 22-migration backup into `s8j_restore` also passed media checksum, login and public credential checks. Application downgrade alone does not reverse migrations; post-migration writes require preservation/replay.
