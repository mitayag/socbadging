# v1.1.13 production deployment record (sanitized)

- Date: 2026-12-06 UTC
- Compose project: `hau_soc_badging_stage2`
- Release commit: `d2d7c2d`
- Images: `hau-soc-badging-{web,worker,migrate}:v1.1.13-d2d7c2d` (`linux/amd64`)
- Signer image unchanged: `hau-soc-badging-signer:v1.1.0-b73dfbd`

## Migration

- Applied: `20261206130000_stage8j_task10_faculty_password_reset`
- Migration count: 39 → 40
- Additive columns/enum verified in production.

## Recovery point

- Encrypted artifact: `backup-2026-12-06T12-57-30-513Z-8876649d.enc`
- SHA-256: `6bc846fa444446a6bae9e736386090e50adcb4b8058120bd82f56bedfd10c6f7`
- Size: 6,490,668 bytes
- Verification: `verified:true`, 21 media entries
- Off-site replication: not configured on this host

The signing-key backup endpoint reports `Signing-key backup is not configured`; the signing key was
unchanged by this release and its existing protected backup/escrow process remains in force.

## Data integrity

| Record                  | Before | After |
| ----------------------- | ------ | ----- |
| Users                   | 12     | 12    |
| Students                | 48     | 48    |
| Classes                 | 4      | 4     |
| Badge issuances         | 6      | 6     |
| Notification deliveries | 7      | 7     |
| Audit rows              | 524    | 524   |

Issued-credential fingerprint (SHA-256 over per-credential SHA-256 values):
`6cdae4a91964d22398cc68b5b21e2a24c20076d14becc91e72eb6ee0ba2b716d` before and after.

## Health

- `/api/health`: `ok`
- Database: ready
- Signer: ready (`eddsa-rdfc-2022`)
- Notification worker heartbeat: fresh
- Backup agent: ready (configuration, dependencies, storage)
- Public `https://socbadging.hausoc.org/api/health`: HTTP 200
- Public login page: HTTP 200

## Security checks

- Trivy v1.1.13 web image: 0 fixed HIGH/CRITICAL findings.
- Trivy v1.1.13 worker image: 0 fixed HIGH/CRITICAL findings.
- `faculty_reset_notification_key` is mounted read-only into web and worker and is not present in the
  repository or ordinary notification metadata.
- Previous v1.1.12 web and worker images retained for rollback.

No live temporary password, reset token, reset URL, password hash, or secret value is recorded here.
