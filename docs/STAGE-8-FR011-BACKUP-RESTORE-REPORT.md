# FR-S8-011 BACKUP, RESTORE AND DISASTER RECOVERY REPORT

**Status:** Implemented and tested with documented advisories.
**Migration:** 35 local (adds BackupJob, BackupSchedule, BackupRestoreDrill).
**Validation:** unit 932/127; integration 191/32; Stage 8 E2E 18; UI/axe 46 routes with 0 automated violations; production build PASS; local health ready (35 migrations).
**Security boundary:** the web/worker containers have no Docker socket, shell, root or host-filesystem access. They call a separately run backup agent with a bearer token and a fixed operation allowlist.

## Implemented

- Administrator **Backup & Restore** module (`/backups`) with manual and pre-upgrade backups, history, verify, isolated drill, encrypted download, delete and schedule/retention settings.
- Backup agent (`scripts/backup-agent.ts`) reuses `scripts/backup.sh`, `verify-backup.sh`, `restore.sh` and `backup-signing-key.sh`; fixed project/output/artifact allowlists; bearer authentication; no arbitrary shell or path input from the web.
- Encrypted archive: tar of DB dump + media + backup properties, encrypted with **AES-256-GCM** (scrypt-derived key, random salt/IV, authentication tag); SHA-256 checksum and size recorded. Wrong passphrase and ciphertext tampering are rejected.
- Web download proxies only the configured encrypted artifact; the agent validates artifact names and stays under `BACKUP_ROOT`.
- Isolated restore drill uses a separately configured disposable project (`hau-soc-badging-drill`), never the primary project.
- Signing-key backup invokes the restricted existing script with a configured key path/passphrase; no key material is exposed to the web.
- Schedule/retention: opt-in schedule, interval, retention days, off-site agent path; worker runs due scheduled backups and retention deletion; failures are audited.
- Audit actions: backup created/failed/verified/deleted/schedule updated/restore drill passed/failed/signing-key backup.
- Permissions: `backup.manage`, `backup.view`, `backup.download`; Admin-only UI.
- No unrestricted production database overwrite action is exposed. Production recovery remains a separate controlled operation.

## Actual validation

- Manual encrypted backup created via UI: **PASS**.
- Artifact download: **PASS**; decrypted archive contains `database.sql`, `media.tar.gz`, `backup.properties`, `SHA256SUMS`.
- Verification: **PASS**.
- Isolated restore drill into disposable project: **PASS**.
- Signing-key encrypted backup: **PASS** (artifact created; key remains outside Git).
- Backup history/status UI + screenshots: **PASS**.
- Security: web has no Docker socket/shell access; agent token required; no production path operation.
- Local health: DB/signer/worker ready; 35 migrations.

Evidence:

- `docs/evidence/stage-8j/backup/backup-history.png`
- `docs/evidence/stage-8j/backup/backup-verified.png`
- `docs/evidence/stage-8j/backup/restore-drill-passed.png`
- `docs/evidence/stage-8j/backup/imported-and-signing-key.png`
- Encrypted downloaded archive retained outside Git at `/tmp/s8fr011-evidence-protected/downloaded-backup.enc` (contains synthetic DB, excluded from tracked deliverables)
- `docs/evidence/stage-8j/backup/decrypted-archive-manifest.txt`
- `docs/evidence/stage-8j/backup/imported-and-signing-key.png`
- `docs/evidence/stage-8j/backup/encryption-validation.json`
- `docs/evidence/stage-8j/backup/scheduler-retention-validation.json`
- Agent/backup artifacts are stored outside Git under `/tmp/hau-soc-backups`; passphrase/key remain protected local files.

## Advisories

- Encrypted browser import is implemented and validated: upload → agent verification → VERIFIED job (screenshot `imported-backup-verified.png`). Production restore remains manual/controlled.
- Off-site copy currently follows the agent-side `BACKUP_OFFSITE_DIR`; institution-specific off-site credentials/transport are not configured.
- Administrator notifications for backup success/failure remain audit/UI-only; no email alerting was added.
- Scheduled-worker integration is implemented but was not exercised through a live interval in this run.
- Backup agent deployment/secret provisioning is documented locally, not containerized in the current Compose profile.
- Full 22→35 migration rehearsal and final credential revalidation remain mandatory.

## Final blocker closure

- Backup download now requires recent password reauthentication, creates a 5-minute account+job-bound grant and audits the download; unauthenticated/no-token/expired/invalid tokens are rejected.
- Agent health/capacity check, concurrent-backup guard, authenticated GCM import and systemd unit/env example added.
- Backup success/failure email notifications remain a post-release advisory.
