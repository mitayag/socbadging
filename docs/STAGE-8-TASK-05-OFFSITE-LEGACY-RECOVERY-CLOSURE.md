# STAGE 8J TASK 05 — OFF-SITE BACKUP SECURITY AND LEGACY RECOVERY CLOSURE

**Baseline commit:** `86f2d63`
**Branch:** `feature/stage-8-release-2`
**Target:** `v1.1.0`
**Local migrations:** 39
**Production migrations:** 22 (untouched)
**Schema changes:** none
**Classification:** TASK 05 PASSED locally; production release remains blocked on documented operator gates.

## 1. Existing implementation discovered

1. The agent copied every local `.enc` file to `BACKUP_OFFSITE_DIR` with `copyFile` and no destination
   validation, canonical-path enforcement, capacity check, overwrite prevention, checksum
   verification, retry handling, or replication audit.
2. The Administrator schedule form accepted a free-form off-site path even though the agent ignored
   that value. This violated the requirement that ordinary user requests cannot select a destination.
3. Agent health only checked that the off-site path was a directory. It did not reject symlinks,
   traversal, permissive ownership/modes, overlap with the primary backup root, missing capacity, or
   replacement after startup.
4. Legacy archives used OpenSSL AES-256-CBC with PBKDF2 (600,000 iterations). The GCM migration
   intentionally rejected them, but no controlled inspection, quarantine, validation, or conversion
   procedure existed.
5. The local `/api/health` `backupAgent:not_ready` result was caused by a stale pre-health agent
   process on port 3200 returning HTTP 404. The client interpreted any unexpected response as
   reachable-but-not-ready instead of a configuration/identity mismatch.

## 2. Off-site destination security corrections

- Configuration is host-only through `BACKUP_OFFSITE_DIR`; the application form and schedule service
  no longer accept or persist a user-supplied destination.
- The destination must be absolute, canonical, outside the primary backup root, and free of `..`
  traversal segments.
- The final configured directory must not be a symbolic link. It must be a directory owned by the
  agent user with mode `0700`; group/other access is rejected.
- The agent resolves the canonical destination, records device/inode/mode, and rechecks them before
  and after replication and restoration operations to detect replacement or filesystem-link changes.
- Capacity is checked before replication with `BACKUP_OFFSITE_MIN_FREE_BYTES`; the incoming artifact
  size is also a lower bound.
- Recovery points and partial files are checked with `lstat`; symlinked or non-regular destinations
  are rejected.
- Destination metadata is written as a `0600` sidecar only after final checksum verification.

## 3. Replication and restoration

- Only encrypted `.enc` artifacts are copied.
- The agent writes a unique partial file, synchronizes it, compares SHA-256 against the source,
  publishes it with an atomic no-overwrite hard link, deletes the partial, and re-verifies the final
  file.
- An existing matching recovery point is returned as `already_replicated`. An existing different
  recovery point is rejected without modification.
- Stale/interrupted matching partial files are removed before a retry; no incomplete transfer is
  reported as successful.
- `POST /v1/offsite/replicate` provides authenticated retry.
- `POST /v1/offsite/drills` restores from the off-site copy only, verifies its checksum, decrypts it,
  validates the archive, and restores into the confirmed disposable project.
- The application records off-site status, checksum, and timestamp in audit context and sends an
  off-site failure notification without changing the local backup result.

## 4. Legacy CBC recovery and conversion

The supported legacy format is OpenSSL AES-256-CBC with PBKDF2 and 600,000 iterations. It is
unauthenticated and is never treated as equivalent to AES-256-GCM.

The operator-only `scripts/legacy-backup-convert.ts` procedure:

- identifies the supported legacy format and rejects GCM/unknown archives;
- requires a protected provenance file with `trusted:true`, approval reference, source name, and
  matching source SHA-256;
- accepts optional independent database/media checksums;
- decrypts with the established OpenSSL implementation into a `0700` temporary workspace;
- enforces archive, extraction, media-entry, and media-size limits;
- rejects absolute paths, traversal, symlinks, hardlinks, devices, duplicate/unexpected entries, and
  incomplete payloads;
- verifies internal `SHA256SUMS` and optional independent payload checksums;
- re-encrypts with AES-256-GCM/scrypt, publishes without overwrite, decrypts and re-extracts the
  output, and compares the payload manifest;
- records source identity, checksum, approval reference, conversion timestamp, and verification in a
  `0600` metadata sidecar;
- preserves the original legacy artifact and removes temporary plaintext in a `finally` cleanup.

## 5. Readiness reconciliation

The client now treats an unexpected/non-agent health response as `misconfigured`, while preserving a
genuine HTTP 503 `not_ready` result. The local stale 404 process was replaced for validation by the
compiled agent using the same application token.

Captured results:

- compiled agent health: `ready`, configuration/dependencies/storage/off-site all ready;
- application `/api/health`: `backupAgent.status=ready`, `reachable=true`;
- after stopping the agent: `backupAgent.status=unavailable`, `reachable=false`;
- after restarting the agent: `backupAgent.status=ready`, `reachable=true`.

Application readiness remains independent of the noncritical agent state.

## 6. Actual validation results

- **Path security:** authorized destination `ready`; traversal, symlink, permissions, overlap,
  missing directory, and insufficient capacity all rejected with distinct safe failure codes.
- **Replication:** source and destination SHA-256 matched; destination mode `0600`; metadata sidecar
  present; protected existing recovery point rejected unchanged; safe retry and interrupted-partial
  cleanup passed.
- **Off-site restoration:** local copy removed; restoration from the off-site copy passed. Synthetic
  password hash, credential payload hash, credential signature, public ID, and artwork checksum all
  matched the source fixture. No historical email was replayed.
- **Legacy recovery:** inspection, correct-passphrase conversion, original preservation, GCM
  round-trip verification, and disposable agent import/verification passed.
- **Legacy rejection:** wrong passphrase, untrusted provenance, oversized archive, malformed
  archive, and unsafe archived symlink all rejected.
- **Mailpit:** 8 actual messages delivered: successful backups, off-site unavailable, insufficient
  off-site storage, drill passed, and drill failed. Repeated off-site failures produced one queued
  alert during the cooldown. No external email was sent.
- **Builds:** backup-agent build and `next build --webpack` passed.
- **Migrations:** local/test **39**; production **22** untouched; no new migration.

## 7. Remaining production-specific requirements

- Approve and mount the institutional off-site destination.
- Add the reviewed systemd `ReadWritePaths` drop-in for only that destination.
- Verify production ownership, mode, capacity reserve, firewall restriction, and custody.
- Validate real legacy provenance and integrity evidence under incident/recovery authorization.
- Keep automatic scheduling and production deployment disabled until their separate approvals pass.
- Do not represent CBC archives as authenticated or GCM-equivalent.

## 8. Checklist status

- **B16 — Off-site backup destination security:** PASS locally.
- **B17 — Legacy CBC recovery compatibility:** PASS locally.

Production release remains **RELEASE BLOCKED** for the unrelated gates and the production-specific
items above. No production access, installation, migration, restoration, external transfer, external
email, push, merge, or tag occurred.

## 9. Evidence

- `docs/evidence/stage-8j/task-05/results.json`
- `docs/evidence/stage-8j/task-05/path-security-results.json`
- `docs/evidence/stage-8j/task-05/offsite-replication-result.json`
- `docs/evidence/stage-8j/task-05/offsite-restoration-result.json`
- `docs/evidence/stage-8j/task-05/legacy-inspection-result.json`
- `docs/evidence/stage-8j/task-05/legacy-conversion-result.json`
- `docs/evidence/stage-8j/task-05/legacy-recovery-results.json`
- `docs/evidence/stage-8j/task-05/notification-results.json`
- `docs/evidence/stage-8j/task-05/offsite-legacy-operational.log`
- `docs/evidence/stage-8j/task-05/local-agent-health.json`
- `docs/evidence/stage-8j/task-05/local-health-ready.json`
- `docs/evidence/stage-8j/task-05/local-health-unavailable.json`
- `docs/evidence/stage-8j/task-05/local-health-recovered.json`

## 10. Commands

```sh
npm run build:backup-agent
npm run format
npm run lint
npm run typecheck
npx vitest run src/modules/backup src/modules/notifications/templates/backup-notification-email.test.ts src/platform/health/health.test.ts src/app/api/health/route.test.ts
TEST_DATABASE_URL=mysql://root:root@127.0.0.1:3311/badging_stage8_test \
  npx vitest run --config vitest.integration.config.ts \
  src/modules/backup/services/backup-notification.integration.test.ts \
  src/modules/backup/services/backup-authorization.integration.test.ts
./scripts/backup-offsite-legacy-operational.test.sh
npm run build
```
