# REL-01 — v1.2.0 Production Evidence

Sanitized evidence for the v1.2.0 production deployment on 2026-12-08. No passwords, tokens,
private keys or unnecessary personal data are included. Hashes are fingerprints, not credentials.

| File                                  | Purpose                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `baseline-inventory.txt`              | Sanitized pre-deployment counts and integrity fingerprints                  |
| `pre-migration-inventory.txt`         | Quiesced pre-migration baseline                                             |
| `post-migration-inventory.txt`        | Counts/fingerprints immediately after the two migrations                    |
| `post-deployment-inventory.txt`       | Final counts/fingerprints after deployment and Course mapping               |
| `integrity-diff-final.txt`            | Baseline vs final diff; only intended additive changes                      |
| `rel01-backup.json`                   | Encrypted backup identity, checksum, size and off-site status               |
| `rel01-verify.json`                   | Backup-agent archive verification result (media entries 22)                 |
| `backup-identity.txt`                 | Artifact location/checksum and drill status                                 |
| `rel01-drill.json`                    | Agent `/v1/drills` sanitized failure (see advisory)                         |
| `drill-integrity.txt`                 | Isolated restore drill counts/fingerprints matching baseline                |
| `signing-key-recovery.txt`            | Approved signing-key backup checksum and recovery match (key hash redacted) |
| `rel01-migrate.log`                   | Prisma migration application log                                            |
| `migration-status.txt`                | `prisma migrate status` and applied migration timestamps                    |
| `academic-backfill.txt`               | Academic years/calendars/terms/periods and class mapping results            |
| `rel01-mapping-before.json`           | Course mapping dry run before creating the missing Course                   |
| `rel01-mapping-after-course.json`     | Dry run showing one HIGH-confidence `6ETHACKING` match                      |
| `rel01-mapping-apply-1.json` / `.err` | First apply: 1 mapping                                                      |
| `rel01-mapping-apply-2.json` / `.err` | Second apply: 0 mappings (idempotent)                                       |
| `course-mapping.txt`                  | Final Course, class association, audit entries and totals                   |
| `rel01-deploy.log`                    | Compose deployment log                                                      |
| `preflight-and-services.txt`          | Host, containers, health, disk/memory, staging isolation                    |
| `image-identities.txt`                | v1.2.0 and preserved rollback image identities; source hash                 |
| `public-smoke.txt`                    | Public health, auth redirects, credential and status-list proofs            |

## Drill advisory

The agent's `POST /v1/drills` endpoint fails with a sanitized error under the systemd
`PrivateTmp=true` sandbox because Docker cannot bind-mount the agent's private temporary payload.
The approved `restore.sh` was run with the same fresh backup into the isolated
`hau-soc-badging-drill` project and media volume; the restored data matched production exactly.
The drill safety gate passed. The endpoint defect is a follow-up item and was not introduced or
worked around by v1.2.0.
