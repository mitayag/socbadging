# STAGE 8 — v1.1.0 PRODUCTION DEPLOYMENT AND ACCEPTANCE

**Date:** 5 December 2026
**Release:** HAU SOC Digital Skills Badging System v1.1.0
**Production:** https://socbadging.hausoc.org
**Host:** `badging-server` (`root@100.126.199.26`)
**Compose project:** `hau_soc_badging_stage2`
**Classification:** **PRODUCTION ACCEPTED WITH ADVISORIES — v1.1.0**

## 1. Release identity

| Item                        | Value                                                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host deployment commit      | `4dfe326fb501c41030f83a14d5439921595ee880`                                                                                                                            |
| Runtime image source commit | `b73dfbd6639d90c814b66f2e2c9e7edefadc3935`                                                                                                                            |
| Image delta                 | Host backup-agent tooling only (`scripts/backup.sh`, `scripts/backup-archive.ts`, systemd unit, signing-key override); not used by the running application containers |
| Images                      | `hau-soc-badging-{web,worker,signer,migrate}:v1.1.0-b73dfbd`, `linux/amd64`                                                                                           |
| Migrations                  | **22 → 39** (17 applied)                                                                                                                                              |
| GitHub CI                   | PASS (`Quality`, commit `4dfe326`)                                                                                                                                    |
| GitHub release              | https://github.com/mitayag/socbadging/releases/tag/v1.1.0                                                                                                             |
| Recovery point              | `/var/backups/hau-soc/stage8-v1.1.0-predeploy-20261205T033813Z`                                                                                                       |

## 2. Approval attestation

The System Owner confirmed Security, DPO and IT approvals and the previously
recorded owner decisions on 5 December 2026, and authorized production
migration, maintenance, rollback and deployment. No external approval
document IDs or per-signatory references were supplied with that attestation;
this report records the owner-provided confirmation exactly as received and
does not fabricate references. The Critical zlib runtime-not-applicable analysis
was independently re-validated against the shipped AMD64 image.

## 3. Gate results

| Gate                               | Result                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1 — Release authorization          | PASS with owner attestation and advisories recorded below                                             |
| 2 — GitHub update                  | PASS (branch `feature/stage-8-release-2`, CI green)                                                   |
| 3 — Production readiness           | PASS (AMD64, 4 vCPU, 3.9 GB RAM; disk headroom restored; volumes preserved)                           |
| 4 — Production backup and recovery | PASS (encrypted DB/media/config/secrets/signing-key; isolated restore verified)                       |
| 5 — Backup agent                   | PASS for local readiness/auth/storage/connectivity; off-site not configured                           |
| 6 — Deployment                     | PASS (migrations 22→39; web/worker/signer/db healthy)                                                 |
| 7 — Functional acceptance          | PASS for live route/public flows; authenticated state-changing workflows covered by local/CI evidence |
| 8 — Data reconciliation            | PASS (counts, password hashes, credential fingerprints unchanged)                                     |
| 9 — Restore normal access          | PASS (HTTPS ready; encrypted backup smoke test PASS)                                                  |
| 10 — Formal release                | PASS (tag `v1.1.0`, GitHub release published)                                                         |

## 4. Migration results

- Applied `prisma migrate deploy` from **22** to **39**; exit status 0.
- Post-migration `_prisma_migrations` count: **39**.
- Migration set includes departments, roles/permissions, resource scopes,
  enrollment notifications/webhooks, monitoring/reminders, faculty lifecycle,
  backup, backup notifications, and suspension expiration.

## 5. Data reconciliation (pre vs post)

| Check                                    | Pre                                | Post                               |
| ---------------------------------------- | ---------------------------------- | ---------------------------------- |
| Users                                    | 7 (2 ACTIVE)                       | 7 (2 ACTIVE)                       |
| Faculty profiles                         | 3                                  | 3                                  |
| Departments                              | 1                                  | 1                                  |
| Courses / classes                        | 5 / 4                              | 5 / 4                              |
| Students / class_students                | 44 / 44                            | 44 / 44                            |
| Badge templates / definitions / versions | 14 / 16 / 22                       | 14 / 16 / 22                       |
| Class badge assignments                  | 14                                 | 14                                 |
| Issuances                                | 4 (3 ACTIVE, 0 EXPIRED, 1 REVOKED) | 4 (3 ACTIVE, 0 EXPIRED, 1 REVOKED) |
| Notification deliveries                  | 5                                  | 5                                  |
| Audit logs                               | 210                                | 210                                |
| Student accounts                         | 2                                  | 2                                  |
| Password-hash fingerprint                | `ca6b8d36…bee03f`                  | `ca6b8d36…bee03f`                  |
| Credential fingerprint                   | `3d366653…d79030`                  | `3d366653…d79030`                  |

Media: 18 files with identical SHA-256 checksums before and after. No
notification replay occurred.

## 6. Historical credential integrity

All existing production credentials resolved through the public page and API:

- 3 ACTIVE credentials and 1 REVOKED credential returned HTTP 200 for page,
  JSON-LD, download, PDF, image and QR.
- Status labels rendered correctly (`ACTIVE` / `REVOKED`).
- All four credentials verified cryptographically through the production signer
  (`outcome: VERIFIED`, key `staging-2026-11`).
- No EXPIRED credential exists in the current production data set; the expired
  path remains covered by the isolated Phase 2 rehearsal evidence.

## 7. Eleven modifications

| #   | Modification                                          | Status                                                  |
| --- | ----------------------------------------------------- | ------------------------------------------------------- |
| 1   | Direct multi-student badge issuance                   | Live; local/CI + prior UAT evidence                     |
| 2   | Rich-text criteria, descriptions and skills           | Live; local/CI evidence                                 |
| 3   | Draft deletion and approved version management        | Live; local/CI evidence                                 |
| 4   | Student enrollment/removal notifications              | Live; worker healthy, outbox preserved                  |
| 5   | System-wide UI/UX improvements                        | Live; production routes render                          |
| 6   | Separate maroon Student Portal                        | Live (`/student/login`, `/student…` routes)             |
| 7   | Custom faculty roles and permissions                  | Live (`/roles-permissions`, `/faculty`)                 |
| 8   | Centralized Department Management                     | Live (`/departments`)                                   |
| 9   | Monitoring, compliance, manual reminders              | Live (`/monitoring`)                                    |
| 10  | Faculty onboarding/suspension/reactivation/expiration | Live (activation + suspension routes)                   |
| 11  | Backup, restore and disaster recovery                 | Live; backup agent ready, create/verify smoke test PASS |

State-changing and destructive workflows were not re-executed against real
production records; they remain covered by the validated local/CI and prior UAT
evidence, per the owner directive.

## 8. Container scan (actual AMD64 images)

Each image: **1 Critical / 16 High / 17 unique**, identical to the approved
baseline; no new findings were introduced.

- Critical: `CVE-2023-45853` (`zlib1g`) — MiniZip-only; runtime analysis shows
  no system `libz` linkage, no mapped `libz`, Node bundled zlib `1.3.1-e00f703`,
  and no MiniZip files/package.
- High: 16 Debian base-image packages (`util-linux`, `gzip`, `libacl1`,
  `libsystemd0`, `libudev1`, `ncurses`, `perl-base`, etc.) with no fixed
  package available in the scanned image.

## 9. Production findings corrected during deployment

The deployment surfaced and corrected three genuine operational defects before
acceptance:

1. **Backup media archive ownership:** `scripts/backup.sh` created the media tar
   as root, so the `hau-backup` service could not `chmod` it. The archive
   container now runs as the invoking user.
2. **Backup verification parser:** `scripts/backup-archive.ts` read the tar size
   from an invalid field, so every agent verification failed. The parser now
   accepts GNU/BSD tar layouts; agent create+verify passes.
3. **Production signing key wiring:** `production.env` contained placeholder
   signing metadata and `SECRETS_DIR` pointed at the staging key directory.
   The public metadata was corrected to the active database key
   (`z6Mkggc2…`) and a production signing-key secret override was added.

## 10. Backup and recovery

- Pre-deployment encrypted backup (DB, media, config, secrets, signing key) with
  SHA-256 checksums.
- Isolated restore drill: DB import PASS, 19-table counts plus password/credential
  fingerprints PASS, 18/18 media checksums PASS.
- Agent pre-deployment backup: create + verify PASS.
- Post-deployment agent backup: create + verify PASS
  (checksum `2cf36b9d…fb530`).
- Recovery point recorded above. Signing key was backed up, never regenerated.

## 11. Advisories and deferrals

- Residual container advisories: 1 Critical / 16 High base-image findings, with
  compensating controls and no fixed package in the image.
- **Off-site backup destination is not configured** (`offsite: not_configured`).
  Automatic backup scheduling remains **disabled** pending the approved off-site
  destination, retention and escrow configuration.
- Backup passphrase is stored at `/etc/hau-soc/secrets/backup_passphrase`; an
  independent off-host escrow copy is still required by the approved key
  lifecycle.
- Performance capacity tiers beyond the existing 1,050-student/25-concurrent
  evidence and full screen-reader/zoom/WCAG testing remain deferred per owner
  acceptance.
- Production-only Playwright authorization remains an explicit operator action.

## 12. Rollback

Verified recovery point:
`/var/backups/hau-soc/stage8-v1.1.0-predeploy-20261205T033813Z`.

Rollback uses the preserved v1.0.0 images
(`hau-soc-badging-web:stage7-release1-c64038b`,
`hau-soc-badging-worker:stage7-release1-c64038b`) and the verified database and
media restore procedure. No database reset, volume deletion, key regeneration,
password reset, or staging-stack change was performed.

## 13. Evidence

- `docs/evidence/stage-8j/production-v1.1.0/` — sanitized migration, backup,
  reconciliation, health, route, credential and scan summaries.
- `docs/evidence/stage-8j/accelerated-phase-02/` — isolated 22→39 rehearsal and
  credential HTTP checks.
- `docs/STAGE-8J-RELEASE-GATE-CHECKLIST.md`
- `docs/operations/production-runbook.md`
- `docs/STAGE-8-ACCELERATED-PHASE-02-*` decision packages.

## 14. Requirement mapping

- **FR-002:** authorization boundaries preserved; production routes redirect to
  login when unauthenticated.
- **FR-010/FR-011/FR-012:** issuance records preserved across 22→39.
- **FR-013:** public verification status labels verified for ACTIVE/REVOKED.
- **FR-015:** JSON-LD, download, PDF, image and QR endpoints verified.
- **FR-016:** revoked credential preserved and verified.
- **FR-020:** audit and notification history preserved; no replay.
- **FR-026:** immutable badge versions and issued snapshots preserved.
- **FR-029:** production migration and data-preservation evidence retained.
- **Security/privacy NFRs:** owner attestation recorded; zlib runtime analysis
  revalidated; off-site/escrow and scheduling remain advisories.

## 15. Final classification

**PRODUCTION ACCEPTED WITH ADVISORIES — v1.1.0**
