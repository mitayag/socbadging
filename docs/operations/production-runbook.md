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

## Health semantics

- HTTP 200 with `readiness: ready`: web, MariaDB, and signer are available with matching public
  key ID and cryptosuite.
- HTTP 503 with `readiness: unavailable`: MariaDB or signer is unavailable; remove the instance.
- `notifications.status: degraded`: SMTP delivery failed recently or the worker heartbeat is stale.
  Credential issuance remains available because notifications use an outbox.
- `notifications.status: unknown`: no worker heartbeat exists, usually because the notification
  worker is disabled or has not started.
- `backupAgent.status`: the host agent is `ready`, reachable but `not_ready`, `misconfigured`,
  `unavailable`, or `unconfigured`. This is operational information only and never includes the
  agent URL or token. An isolated agent outage does not change web `readiness`; the Administrator
  `/backups` page provides the safe readiness detail.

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

Follow the separate backup/restore runbook for every drill. Record recovery point, recovery time,
row/checksum comparisons, public credential resolution, and media verification. Back up the signing
key separately with `scripts/backup-signing-key.sh`; never include it in the DB/media backup set.

## Scaling and known boundaries

MariaDB coordinates outbox claims and shared rate limits across instances. Add workers cautiously
and monitor provider throughput. Phase 8 credentials are cryptographically signed Open Badges
3.0-aligned records. Production activation, final conformance evidence, and official 1EdTech review
remain required before any certification claim.
