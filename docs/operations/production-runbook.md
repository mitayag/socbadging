# Production Operations Runbook

## Deployment

Production Compose reference:
`compose.production.yaml`, `deploy/production.env.example`, `deploy/secrets/README.md`, and the Stage
5D reports (`STAGE5D-*.md`). Development Compose remains `compose.yaml`.

1. Configure secrets outside source control from `deploy/production.env.example` and
   `deploy/secrets/README.md`; use unique database, bootstrap, and SMTP credentials.
2. Configure `APP_URL` with the canonical HTTPS URL. Keep `TRUST_PROXY=false` unless a trusted proxy
   overwrites `X-Forwarded-For`.
3. Create and verify a current database/media backup before deployment.
4. Follow the signing-key lifecycle runbook, then start `db-init`, `db`, `migrate`, `media-init`,
   `signer`, `web`, and `worker`; use one worker initially. Production services use file secrets and
   pinned image digests.
5. Confirm the migration container exits successfully with no pending migrations.
6. Build, install, and verify the host backup agent using
   `docs/operations/backup-agent-production.md`. Confirm Compose created
   `hau-soc-badging-prod_backup_agent`, then start `hau-soc-backup-agent` and verify authenticated
   `GET /v1/health`. Keep automatic backup scheduling disabled until its separate approval checks
   pass.
7. Verify `/api/health`, worker health, and a controlled notification through the configured SMTP
   provider.

### v1.1.0 production notes (5 December 2026)

- Runtime images: `hau-soc-badging-{web,worker,signer,migrate}:v1.1.0-b73dfbd`
  (`linux/amd64`), built from commit `b73dfbd`; the host deployment checkout is
  `4dfe326`.
- Production signing key: when `SECRETS_DIR=/etc/hau-soc/secrets` contains the
  staging key, include `deploy/production-signing-key.override.yaml` after
  `compose.production.yaml`. It defaults `PRODUCTION_SIGNING_KEY_FILE` to
  `/etc/hau-soc/socbadging-secrets/signing_key`. Without it the signer stays
  unready.
- Backup agent project: set `BACKUP_PROJECT=hau_soc_badging_stage2`; the systemd
  unit derives the network name `${BACKUP_PROJECT}_backup_agent`.
- Off-site replication remains disabled (`BACKUP_OFFSITE_DIR` empty). Keep
  automatic backups disabled until the approved destination, retention and
  passphrase escrow are recorded.
- Production launch set: `compose.production.yaml` +
  `/var/tmp/socbadging-stage6d/production-brevo.override.yaml` + the v1.1.0 image
  override + the production signing-key override.
- v1.1.1 (5 December 2026): web-only responsive-shell hotfix. Image
  `hau-soc-badging-web:v1.1.1-aca9b7b`, selected by including
  `/etc/hau-soc/compose/v1.1.1-web.override.yaml` after the v1.1.0 image override.
  Recreate only `web` (`up -d --no-deps --no-build web`); no migrations, no
  database/signer/worker/backup-agent restart.

## Health semantics

- HTTP 200 with `readiness: ready`: web, MariaDB, and signer are available with matching public
  key ID and cryptosuite.
- HTTP 503 with `readiness: unavailable`: MariaDB or signer is unavailable; remove the instance.
- `notifications.status: degraded`: SMTP delivery failed recently or the worker heartbeat is stale.
  Credential issuance remains available because notifications use an outbox.
- `notifications.status: unknown`: no worker heartbeat exists, usually because the notification
  worker is disabled or has not started.
- `backupAgent.status`: the host agent is `ready`, reachable but `not_ready`, `misconfigured`,
  `unavailable`, or `unconfigured`. A non-agent response such as a 404 from the wrong service is
  `misconfigured`, not a genuine not-ready agent. This is operational information only and never
  includes the agent URL or token. An isolated agent outage does not change web `readiness`; the
  Administrator `/backups` page provides the safe readiness detail, including the off-site check.

The worker container’s health check confirms its process remains alive; `/api/health` confirms the
database-persisted worker heartbeat and mail state.

## Logs and privacy

Application operational events are one-line JSON. Search by `event`, `eventId`, `status`, and
`errorCategory`. Structured logging redacts email, SMTP/auth credentials, tokens, message content,
credential JSON, and recipient snapshots recursively. Never add raw notification payloads, complete
provider responses, database URLs, or secrets to logs. Restrict and rotate container logs.

## SMTP operation and rotation

Update `SMTP_HOST`, port/TLS mode, username/password, sender, and optional reply-to through the
deployment secret store. Restart the worker, confirm a fresh heartbeat, and send a controlled test.
Rotate credentials immediately after suspected disclosure. Issuance transactions do not wait for
SMTP; inspect the Administrator notification dashboard for retryable and terminal failures.

## Recovery

- Database outage: stop writes at the proxy, restore database service, verify migrations, inspect
  `/api/health`, then return web instances to service.
- Worker outage: keep web online, restart one worker, verify heartbeat freshness, and monitor queued
  notifications. Claim leases allow abandoned work to be retried safely.
- SMTP outage: keep web online, correct provider configuration, restart worker, and use audited
  Administrator retry controls for terminal failures.
- Media loss: restore the database and matching media archive from the same verified backup set.
- Off-site replication unavailable or insufficient capacity: keep the verified local encrypted
  artifact, correct the approved destination mount/ownership/mode/capacity or systemd writable-path
  drop-in, then retry replication. Do not report replication success until the destination SHA-256 is
  verified. Never broaden the destination to a parent path or expose it to web/worker containers.
- Off-site restoration: use only the agent's authenticated off-site drill against a confirmed
  disposable project. Compare synthetic password hashes, credential/signature hashes, public IDs, and
  media checksums. Do not restore an off-site copy directly over production.
- Legacy CBC archive: follow `docs/operations/legacy-backup-recovery.md`. Preserve the original,
  require trusted provenance, validate in quarantine, convert to GCM, verify, and restore only into a
  disposable target. CBC is unauthenticated and is not equivalent to GCM.

Follow the separate backup/restore runbook for every drill. Record recovery point, recovery time,
row/checksum comparisons, public credential resolution, media verification, destination checksum,
and off-site replication timestamps. Back up the signing key separately with
`scripts/backup-signing-key.sh`; never include it in the DB/media backup set.

## Scaling and known boundaries

MariaDB coordinates outbox claims and shared rate limits across instances. Add workers cautiously
and monitor provider throughput. Phase 8 credentials are cryptographically signed Open Badges
3.0-aligned records. Production activation, final conformance evidence, and official 1EdTech review
remain required before any certification claim.
