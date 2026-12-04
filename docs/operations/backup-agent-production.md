# Production Backup-Agent Installation and Operations

**Scope:** host-side backup agent for the HAU SOC Badging System. This document is an operator
procedure, not authorization to deploy. Do not run it against production without separate approval.
Automatic backup scheduling must remain disabled until storage, encryption, retention, connectivity,
and restoration have been verified and approved.

## 1. Supported runtime and packages

Supported target: Ubuntu 24.04 LTS with systemd 255 or a compatible Linux distribution using the
same systemd and Docker interfaces. The production runtime is **Node.js 22 LTS** at `/usr/bin/node`.
The compiled agent uses only Node.js built-ins; production does not require `tsx`, TypeScript,
`node_modules`, or development tooling.

Required packages:

- Node.js 22 LTS from the institutionally approved package source;
- Docker Engine with the `docker` group and Docker Compose v2;
- `systemd`, `tar`, `sh`, `sha256sum`, `openssl`, `curl`, `ca-certificates`, and `iproute2`.

On Ubuntu, Docker and the shell dependencies are available as `docker.io`, `docker-compose-v2`,
`tar`, `coreutils`, `openssl`, `curl`, `ca-certificates`, and `iproute2`. Install Node.js 22 from the
approved Node.js distribution rather than using an older distribution-default Node.js. Verify:

```sh
/usr/bin/node --version
/usr/bin/docker compose version
/usr/bin/docker info
systemctl --version
tar --version
```

## 2. Build the actual service executable

Run from a trusted release checkout on the build host:

```sh
npm ci
npm run build:backup-agent
/usr/bin/node --check dist/backup-agent/backup-agent.js
sha256sum dist/backup-agent/backup-agent.js dist/backup-agent/backup-agent-core.js
```

`tsconfig.backup-agent.json` compiles `scripts/backup-agent.ts` and its small core module to portable
JavaScript under `dist/backup-agent/`. The systemd service executes
`/opt/hau-soc/agent/backup-agent.js`; it does not execute TypeScript source. Record the artifact
hashes in the deployment evidence and install exactly those files.

## 3. Installation paths

| Path                                               | Purpose                                               | Required ownership/mode                           |
| -------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------- |
| `/opt/hau-soc/agent/`                              | Compiled JavaScript and module package metadata       | `root:hau-backup`, directory `0750`, files `0644` |
| `/opt/hau-soc/scripts/`                            | Fixed backup/restore/verification/signing-key scripts | `root:hau-backup`, `0550`                         |
| `/opt/hau-soc/README.backup-agent.md`              | Installed operator reference                          | `root:hau-backup`, `0640`                         |
| `/etc/hau-soc/backup-agent.env`                    | Non-secret agent configuration                        | `root:hau-backup`, `0640`                         |
| `/etc/hau-soc/secrets/`                            | Host secret source files                              | `root:root`, `0700`; files `0600`                 |
| `/var/lib/hau-soc-backups`                         | Encrypted backup destination                          | `hau-backup:hau-backup`, `0700`                   |
| `/etc/systemd/system/hau-soc-backup-agent.service` | Managed service definition                            | `root:root`, `0644`                               |

Do not place database dumps, encryption passphrases, tokens, or backup archives in the source
checkout.

## 4. Dedicated identity and Docker privilege

`hau-backup` is a system account with no login shell and no home directory. The installer adds it to
the `docker` group only because the fixed backup scripts must inspect the approved Compose project,
dump its database, and archive its media volume.

**Docker-group membership is host-root-equivalent.** `NoNewPrivileges=true` does not restrict what
the Docker daemon will do on behalf of a Docker client. Only this isolated host agent receives that
privilege. Do not mount `/var/run/docker.sock` into the web, worker, signer, database, or reverse
proxy containers. Do not add a shell/exec endpoint to the agent.

## 5. Install without replacing secrets

Run as root after building:

```sh
./scripts/install-backup-agent.sh
```

The installer:

1. verifies Linux, Node.js 22, Docker, Compose v2, and the compiled artifact;
2. creates `hau-backup` and its group if absent;
3. installs the generated JavaScript and allowlisted scripts at the explicit paths above;
4. creates restricted configuration and storage directories;
5. installs the non-secret environment example only when no environment file exists;
6. installs and verifies the systemd unit, reloads systemd, and enables the service;
7. does **not** create, print, replace, or delete any secret and does **not** start the service.

Before an upgrade, preserve the prior generated installation if rollback may be required:

```sh
cp -a /opt/hau-soc /opt/hau-soc.pre-upgrade
```

This directory must not contain secret files or backup archives.

## 6. Provision secrets securely

Follow `deploy/secrets/README.md`. Create independent values without printing them:

```sh
install -d -m 0700 /etc/hau-soc/secrets
openssl rand -base64 48 > /etc/hau-soc/secrets/backup_agent_token
openssl rand -base64 64 > /etc/hau-soc/secrets/backup_passphrase
chmod 0600 /etc/hau-soc/secrets/backup_agent_token /etc/hau-soc/secrets/backup_passphrase
```

- `backup_agent_token` is shared by the web container, notification worker, and host agent. Compose
  mounts it at `/run/secrets/backup_agent_token`; systemd mounts it at
  `/run/credentials/hau-soc-backup-agent.service/backup_agent_token`.
- `backup_passphrase` is used only by the host agent and is mounted at
  `/run/credentials/hau-soc-backup-agent.service/backup_passphrase`.
- The database password is **not** placed in the agent environment. The fixed backup script invokes
  `docker compose exec db`; the database container reads its own approved Compose secret.
- `BACKUP_PROJECT=hau-soc-badging-prod` must match the production Compose project. The drill project
  must be a separately created disposable project, never the production project.
- Keep an independently protected recovery copy of the encryption passphrase. Losing it makes old
  encrypted archives unrecoverable. Retain prior passphrases under the approved key lifecycle because
  rotation does not re-encrypt old archives.

The agent refuses to start when the token is absent/placeholder/too short or the passphrase file is
missing or empty. Startup failures contain no secret values.

## 7. Configure the host agent

Review `/etc/hau-soc/backup-agent.env` against `deploy/backup-agent.env.example`:

```ini
BACKUP_ROOT=/var/lib/hau-soc-backups
BACKUP_PROJECT=hau-soc-badging-prod
BACKUP_DRILL_PROJECT=hau-soc-badging-drill
BACKUP_PASSPHRASE_FILE=/run/credentials/hau-soc-backup-agent.service/backup_passphrase
BACKUP_AGENT_TOKEN_FILE=/run/credentials/hau-soc-backup-agent.service/backup_agent_token
BACKUP_AGENT_HOST=172.31.250.1
BACKUP_AGENT_PORT=3200
BACKUP_AGENT_REQUEST_TIMEOUT_MS=900000
BACKUP_OFFSITE_DIR=
BACKUP_OFFSITE_MIN_FREE_BYTES=5368709120
BACKUP_MIN_FREE_BYTES=5368709120
BACKUP_MAX_ARCHIVE_BYTES=536870912
BACKUP_MAX_EXTRACTED_BYTES=2147483648
BACKUP_MAX_MEDIA_ENTRIES=100000
BACKUP_SIGNING_KEY_PATH=
BACKUP_SIGNING_KEY_METADATA=
```

#### Secure off-site destination

Off-site replication is disabled when `BACKUP_OFFSITE_DIR` is empty. When an institutional
destination is approved:

1. Mount or create a dedicated directory outside the primary backup root.
2. Set ownership to `hau-backup:hau-backup` and mode `0700`; the agent rejects group/other access and
   destinations owned by another user.
3. Configure an absolute canonical path with no `..` segments and no final symbolic link. Parent
   system aliases are resolved, but the configured final directory and every recovery point must be
   regular files/directories.
4. Add a reviewed systemd drop-in that grants only that exact directory as an additional
   `ReadWritePaths` entry. Do not grant `/mnt`, `/media`, `/srv`, or the host filesystem.
5. Set `BACKUP_OFFSITE_MIN_FREE_BYTES` to the approved free-space reserve. The default inherits
   `BACKUP_MIN_FREE_BYTES`.
6. Keep the destination outside the application containers. Web and worker never receive its path or
   host filesystem access; only the host agent writes there.

Configuration is host-only. The Administrator schedule form no longer accepts a destination path, and
ordinary application requests cannot select an off-site directory. Changing the destination is a
host configuration change followed by a service restart and health review.

The agent copies only encrypted `.enc` artifacts. It writes a unique partial file in the destination,
synchronizes it, verifies SHA-256 against the source, publishes it with a no-overwrite hard link,
re-verifies the final file, and records a `0600` metadata sidecar. It never replaces an existing
recovery point. An interrupted transfer leaves no successful final artifact; stale matching partial
files are removed before a safe retry. The destination is re-canonicalized and its device/inode/mode
are rechecked before and after each operation to detect replacement or symlink changes.

Leave ordinary signing-key backup disabled until its separate credential lifecycle is approved. The
private signing key is never included in ordinary database/media backups.

## 8. Configure production Compose

Use `deploy/production.env.example` and `deploy/secrets/README.md`. The checked-in production Compose
configuration provides:

- `BACKUP_AGENT_URL=http://172.31.250.1:3200` for web and worker;
- 15-minute operation and 5-second health timeout defaults, bounded by the application client;
- the `backup_agent_token` file secret for web and worker only;
- a dedicated internal bridge named `br-hau-backup` with subnet `172.31.250.0/24` and host gateway
  `172.31.250.1`;
- no published agent port and no Docker socket mount.

Validate with synthetic or approved production inputs without printing secret contents:

```sh
docker compose --env-file /etc/hau-soc/production.env \
  -f compose.production.yaml config > /tmp/hau-soc-compose.validated.yaml
```

Start the approved application services so Compose creates the network:

```sh
docker compose --env-file /etc/hau-soc/production.env -f compose.production.yaml \
  up -d --build db-init db migrate media-init signer web worker
docker network inspect hau-soc-badging-prod_backup_agent
```

The systemd unit also checks for this network before starting the agent. `172.31.250.1` is a host
bridge address, not container loopback. Do not substitute `127.0.0.1` or `localhost` in the container
configuration.

Host firewall policy must allow TCP/3200 only from `172.31.250.0/24` on `br-hau-backup` and deny it
on public and other interfaces. Integrate this with the existing firewall rather than replacing its
rules. Never forward or reverse-proxy port 3200 through Nginx Proxy Manager or an internet-facing
listener.

## 9. Install and manage the systemd service

```sh
systemctl daemon-reload
systemctl enable hau-soc-backup-agent
systemctl start hau-soc-backup-agent
systemctl status hau-soc-backup-agent --no-pager
```

The unit uses:

- `User=hau-backup`, `Group=hau-backup`, and only the required supplementary `docker` group;
- `WorkingDirectory=/opt/hau-soc` and the compiled `/opt/hau-soc/agent/backup-agent.js` executable;
- `LoadCredential` for token and passphrase files;
- `Restart=on-failure`, `RestartSec=5s`, and a bounded start rate;
- `TimeoutStopSec=30s`, SIGTERM shutdown, and journal logging;
- `ProtectSystem=strict`, `ProtectHome=true`, `PrivateTmp=true`, `NoNewPrivileges=true`, and a writable
  allowlist containing only `/var/lib/hau-soc-backups` plus the separately reviewed off-site directory
  drop-in when replication is approved.

Manage recovery and shutdown with:

```sh
systemctl restart hau-soc-backup-agent
systemctl stop hau-soc-backup-agent
journalctl -u hau-soc-backup-agent --since '-15 minutes' --no-pager
```

Do not use `systemctl show` or process-environment dumps as a way to display credentials.

## 10. Verify health and container connectivity

The authenticated endpoint is `GET /v1/health`. It returns only readiness state and safe check codes;
it never returns the token, passphrase, database URL, command output, or filesystem contents.

Create a temporary protected curl configuration and remove it afterward:

```sh
printf 'header = "Authorization: Bearer %s"\n' \
  "$(cat /etc/hau-soc/secrets/backup_agent_token)" > /tmp/hau-agent-auth.conf
chmod 0600 /tmp/hau-agent-auth.conf
curl --config /tmp/hau-agent-auth.conf http://172.31.250.1:3200/v1/health
```

Expected ready response: HTTP 200 with `"status":"ready"` and configuration, dependency, storage, and
off-site checks ready (or `offsite:"not_configured"` when replication is intentionally disabled).
HTTP 503 with `"status":"not_ready"` means the process is reachable but cannot safely execute
backups. Safe off-site failure codes include `OFFSITE_PATH_TRAVERSAL`, `OFFSITE_SYMLINK`,
`OFFSITE_PERMISSIONS`, `OFFSITE_OVERLAPS_BACKUP_ROOT`, `OFFSITE_UNAVAILABLE`,
`OFFSITE_INSUFFICIENT_STORAGE`, and `OFFSITE_INTEGRITY_FAILED`. HTTP 401 means the client credential
is wrong. A connection failure means the agent or network path is unavailable. An unexpected
non-agent health response is reported as `misconfigured`, not as a genuine not-ready agent.

Verify from an approved container attached to the restricted bridge. Use a file mount for the token;
do not place it in frontend JavaScript or a public health endpoint. `/api/health` reports only
`backupAgent.status` and `backupAgent.reachable`. An agent outage does not make badge issuance
unavailable; the Administrator `/backups` page shows the detailed safe status.

## 11. Backup smoke test

Using an Administrator account and synthetic/approved test data:

1. Open `/backups` and confirm Agent Readiness is ready.
2. Select **Create Backup Now**.
3. Confirm a successful `SUCCEEDED` job and an encrypted `.enc` artifact.
4. Select verification and confirm `VERIFIED` with `verificationStatus=PASSED`.
5. Download only after current-password reauthentication and compare the downloaded SHA-256 checksum
   with the job record.
6. Run an isolated restoration drill only against a pre-created disposable Compose project.
7. When off-site replication is approved, confirm the result reports `offsiteReplication.status` as
   `replicated`, the destination SHA-256 equals the source, the metadata sidecar exists with mode
   `0600`, and the off-site drill succeeds after removing the local copy from a disposable test.
8. Confirm Task 03 success and failure notifications in the authorized test mailbox.
9. Repeat off-site unavailable, insufficient-capacity, overwrite, interruption/retry, and failed-drill
   checks in the disposable environment before enabling scheduling.

Encrypted artifacts are written to a `.partial` file and atomically renamed, so an interrupted write
is not presented as a completed backup. A failed agent request marks the application job `FAILED`.
Existing `.enc` archives are not rewritten during restart, verification, or drill operations.
Concurrent backup requests are rejected while one backup is active.

## 12. Scheduling and retention approval

Keep **Automatic backups enabled** unchecked until all of the following are approved:

- storage ownership, capacity threshold, and retention period;
- encryption passphrase escrow and recovery test;
- scheduled-worker connectivity and notification recipients;
- successful isolated restoration and credential/media comparisons;
- off-site destination policy, if configured.

The worker executes scheduled backups and retention deletion. Recent artifacts inside retention must
remain untouched. Verify scheduled success and retention behavior in a disposable environment before
approval.

## 13. Failure diagnostics

| Symptom                                          | Safe checks                                                                                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| HTTP 401                                         | Confirm the Compose and systemd token files match; do not print either value.                                                                                                                                      |
| Connection refused                               | Check service status, `br-hau-backup`, gateway address, firewall, and `ExecStartPre` network inspection.                                                                                                           |
| `not_ready` / `RUNTIME_DEPENDENCIES_UNAVAILABLE` | Verify `docker info`, `docker compose version`, `tar`, `sh`, and `sha256sum` as the service identity where practical.                                                                                              |
| `STORAGE_UNAVAILABLE`                            | Check `/var/lib/hau-soc-backups` ownership, mode, mount state, and read/write access.                                                                                                                              |
| `INSUFFICIENT_STORAGE`                           | Check free blocks/inodes and `BACKUP_MIN_FREE_BYTES`; do not delete retained archives to bypass policy.                                                                                                            |
| `OFFSITE_*` failure code                         | Check the approved dedicated mount, ownership `hau-backup`, mode `0700`, no final symlink/traversal, capacity reserve, and the exact systemd `ReadWritePaths` drop-in. Never broaden access to a parent directory. |
| Startup failure after secret change              | Inspect `journalctl -u hau-soc-backup-agent`; verify credential filenames and nonempty contents without displaying them.                                                                                           |
| Repeated restart                                 | Review the last journal error, network precondition, Node.js version, and generated artifact checksum.                                                                                                             |
| Failed backup or drill                           | Treat the job as failed; verify agent health and retry only after correcting the cause. Do not mark it successful manually.                                                                                        |

## 14. Safe rollback

1. Stop and disable `hau-soc-backup-agent`.
2. Restore the prior generated `/opt/hau-soc` installation and systemd unit, then run
   `systemctl daemon-reload` and restart the prior service only if its configuration is still valid.
3. Roll back Compose to the prior reviewed configuration if connectivity or secret wiring is
   incompatible. Do not put the token in an environment example or public file.
4. Preserve `/etc/hau-soc/secrets`, `/var/lib/hau-soc-backups`, the approved off-site recovery
   points, the database, and all audit/history records. Do not delete encrypted archives during
   application rollback.
5. Verify application `/api/health`. Badge issuance can remain available while the agent is offline.
6. Keep automatic scheduling disabled until the restored or corrected agent passes readiness and an
   isolated smoke test again.

Task 05 does not authorize production installation, secret modification, deployment, migration,
restoration, off-site transfer, legacy recovery of real archives, or external email. Legacy CBC
recovery is an operator-only procedure described in `docs/operations/legacy-backup-recovery.md`.
