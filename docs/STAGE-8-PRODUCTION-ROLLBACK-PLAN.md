# STAGE-8 PRODUCTION ROLLBACK PLAN

Application rollback does **not** reverse database migrations automatically.

- Restore the pre-deployment database backup into a separate instance and validate it.
- Repoint the application to the restored database only after integrity checks.
- Revert application containers to the prior release image.
- Confirm signing keys, media, notification worker and public URLs.
- Preserve Stage 8-created records for forensic reconciliation if a partial migration occurred.
- Document the exact migration boundary; do not run down-migrations blindly.
