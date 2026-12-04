# STAGE 8 TASK 04 — BACKUP-AGENT OPERATIONAL READINESS

- **Date:** 4 December 2026
- **Base commit:** `319a059`
- **Requirements:** `REQUIREMENTS.md` §5 P1 backup/restore automation and stronger operational monitoring; Stage 8J B12–B15
- **Classification:** TASK 04 PASSED

## 1. Confirmed original deployment defects

The original implementation had all reported defects:

1. systemd referenced `/opt/hau-soc/scripts/backup-agent.js`, but the documented source contained only TypeScript and no reproducible build/install procedure for that file.
2. Production Compose had no backup-agent URL or token-secret wiring for web or worker.
3. Container-to-host connectivity was unverified, and loopback binding could not serve Linux containers.
4. Managed installation, startup, restart, and recovery were unverified.
5. No dedicated authenticated agent readiness endpoint existed.
6. Production token/passphrase provisioning was incomplete, and the example off-site path was not covered by the systemd writable allowlist.

The off-site destination is now disabled by default pending Task 05; no broad writable path was added.

## 2. Agent build and executable verification

Added `tsconfig.backup-agent.json` and `npm run build:backup-agent`. The build compiles
`scripts/backup-agent.ts` and `scripts/backup-agent-core.ts` into:

- `dist/backup-agent/backup-agent.js`
- `dist/backup-agent/backup-agent-core.js`

The runtime uses only Node.js built-ins. Production does not need `tsx`, TypeScript, `node_modules`,
or other development tooling. Node.js 22 LTS is the documented runtime.

Artifact SHA-256 values:

- agent: `9d14e1b49c710ac8effbfd909292660110e7da56903ae3050b4bcafa55bea8dc`
- core: `c633912fd0c4a7ea68251f7f3868678729ea38601dbae895dc2975af23948b23`

Verification performed:

- TypeScript compilation and `node --check`: PASS.
- Linux x64 Node.js `v22.23.5` syntax check: PASS.
- Linux arm64 Node.js `v22.23.2` execution under systemd: PASS.
- Authenticated backup, verification, download, and health requests against the generated artifact:
  PASS.

## 3. Managed service configuration

`deploy/hau-soc-backup-agent.service` now defines:

- dedicated `hau-backup` identity and explicit `/opt/hau-soc` working directory;
- `/usr/bin/node /opt/hau-soc/agent/backup-agent.js` as the actual executable;
- non-secret `/etc/hau-soc/backup-agent.env` plus systemd `LoadCredential` token/passphrase mounts;
- a Compose-network startup precondition;
- `Restart=on-failure`, five-second delay, bounded start rate, SIGTERM graceful shutdown, and journal
  logging;
- `ProtectSystem=strict`, `ProtectHome=true`, `PrivateTmp=true`, `NoNewPrivileges=true`, and only
  `/var/lib/hau-soc-backups` writable.

The dedicated account belongs to the `docker` group because the fixed scripts must access the
approved Compose database and media volume. This is documented as host-root-equivalent privilege.
The web and worker do not receive the Docker socket.

`scripts/install-backup-agent.sh` installs the compiled artifact and fixed scripts, creates the
identity/directories, validates the unit, and enables but does not start the service. It does not
create or overwrite secret files. Secret content hashes and mode `0600` were preserved during the
installation test.

## 4. Actual managed-service tests

Executed inside a disposable Ubuntu 24.04/systemd 255 Linux container with nested Docker. The nested
Docker daemon used `vfs` to avoid overlay-on-overlay failures. systemd mount propagation was
explicitly configured for credentials. This was an actual Linux/systemd test, not a macOS claim.

| Check                                                | Result                                     |
| ---------------------------------------------------- | ------------------------------------------ |
| Service installation and generated executable        | PASS                                       |
| Secret content and `0600` modes preserved            | PASS                                       |
| Managed startup and authenticated readiness          | PASS                                       |
| Container-to-host-gateway authenticated connectivity | PASS                                       |
| Stop, start, and restart                             | PASS                                       |
| Recovery after forced SIGKILL                        | PASS                                       |
| Missing-secret startup failure and safe recovery     | PASS                                       |
| Invalid-token denial                                 | PASS — HTTP 401                            |
| Storage permission failure                           | PASS — HTTP 503 with `STORAGE_UNAVAILABLE` |
| Authenticated encrypted backup/verify/download       | PASS                                       |
| Restart preservation of existing artifact checksum   | PASS                                       |
| Concurrent backup rejection                          | PASS                                       |

The managed-service payload was a synthetic backup fixture. Real Docker database/media backup and
restoration were tested separately through the application. Evidence:
`docs/evidence/stage-8j/task-04/managed-service.log`.

## 5. Production Compose configuration and connectivity

Production Compose now provides web and worker with:

- `BACKUP_AGENT_URL=http://172.31.250.1:3200`;
- bounded operation and health timeout configuration;
- `backup_agent_token` mounted through the existing file-secret entrypoint;
- membership in the restricted `backup_agent` bridge.

The bridge is `br-hau-backup`, subnet `172.31.250.0/24`, gateway `172.31.250.1`. The host agent binds
only to that gateway. No agent port is published, and no reverse-proxy route is defined. Compose
configuration validation passed with synthetic secrets. Web and worker have no Docker socket mounts
and only the named media volume.

An actual nested-Linux container attached to that bridge authenticated to the host agent at
`172.31.250.1:3200` and received a ready health response. See
`docs/evidence/stage-8j/task-04/production-compose.yaml` and `managed-service.log`.

## 6. Agent health and application integration

Added authenticated `GET /v1/health` with safe checks for:

- required configuration and passphrase availability;
- `sh`, `tar`, checksum utility, Docker daemon, and Compose v2;
- backup storage read/write access and minimum free capacity;
- optional off-site destination accessibility.

Responses distinguish:

- HTTP 200 `status=ready`;
- HTTP 503 `status=not_ready` with safe failure codes;
- HTTP 401 for invalid authentication;
- connection failure for an unavailable agent.

The application client now has bounded operation and health timeouts. `/api/health` reports only
`backupAgent.status` and `backupAgent.reachable`; agent failure does not make badge issuance
unavailable. `/backups` displays safe agent readiness and dependency/storage/off-site status.

Known-good response:

```json
{
  "status": "ready",
  "readiness": "ready",
  "checks": {
    "configuration": "ready",
    "dependencies": "ready",
    "storage": "ready",
    "offsite": "not_configured"
  },
  "failures": []
}
```

## 7. Secret provisioning

`deploy/secrets/README.md` now documents independent `backup_agent_token` and `backup_passphrase`
files with mode `0600`. Compose mounts the token as a file secret. systemd uses `LoadCredential` for
both values. The database password remains inside the Compose database service; the agent receives
no database URL or database password.

Missing/placeholder/short tokens and missing/empty passphrases fail startup safely. Secret values
were not printed in test logs, service configuration, frontend configuration, health responses, or
application health output. No real production secret was obtained or changed.

## 8. Backup and restoration testing

`src/modules/backup/services/backup-agent-operational.integration.test.ts` passed **7/7** tests using
synthetic local data and disposable Compose projects:

1. application-created encrypted backup;
2. integrity verification and reauthenticated encrypted download with matching SHA-256;
3. scheduled backup and recent-artifact retention protection;
4. isolated restoration drill;
5. concurrent request rejection;
6. generic, unavailable-agent, and storage failures recorded as `FAILED`, never `SUCCEEDED`;
7. failed isolated drill with sanitized result.

Encrypted artifacts now use atomic `.partial` writes and rename. Existing artifacts are not
rewritten during restart, verification, or drills. Import uses exclusive creation and rejects an
existing artifact name without changing its content. Concurrent backup protection is set before the
first asynchronous operation.

All generated secrets, archives, test containers, projects, and volumes were removed. No backup
archive or database dump is committed.

## 9. Notification regression

Task 03 infrastructure was reused without introducing another framework. Actual Mailpit SMTP
verification delivered **7 messages**:

- 2 successful-backup alerts;
- 3 backup-failure/storage alerts;
- 1 successful isolated-drill alert;
- 1 failed isolated-drill alert.

The failure messages included the safe storage-capacity explanation. No external email was sent.

## 10. Privilege isolation and security

Verified:

- unknown operation endpoint: HTTP 404;
- traversal attempt: HTTP 404;
- missing authentication: HTTP 401;
- existing-artifact overwrite: rejected with original content preserved;
- web/worker Docker socket: absent;
- unrestricted web/worker host filesystem access: absent;
- fixed operation/project allowlists and restricted artifact identifiers: preserved;
- AES-256-GCM authenticated encryption: preserved;
- download current-password reauthentication: preserved and tested;
- production restore endpoint: not exposed;
- ordinary private-signing-key backup: disabled by default.

## 11. Validation counts and runtime

| Check                                        | Result                        |
| -------------------------------------------- | ----------------------------- |
| Prettier                                     | PASS                          |
| ESLint, zero warnings                        | PASS                          |
| TypeScript                                   | PASS                          |
| Shell syntax                                 | PASS                          |
| Affected unit suites                         | **6 files / 37 tests passed** |
| Targeted existing integration suites         | **3 files / 33 tests passed** |
| Operational integration suite                | **1 file / 7 tests passed**   |
| Total integration tests                      | **40 passed**                 |
| Agent build and Linux artifact verification  | PASS                          |
| Managed-service lifecycle/connectivity suite | PASS                          |
| Actual Mailpit notifications                 | **7 delivered**               |
| Production application build, Next.js 16.4.6 | PASS                          |
| Schema migrations added                      | **0**                         |
| Local/test migration count                   | **39**                        |
| Production migration count                   | **22**, untouched             |

Refreshed local `/api/health` returned `status=ok`, `readiness=ready`, ready database/signer,
fresh worker heartbeat, and `backupAgent.status=not_ready`, `reachable=true`. The isolated local
agent state did not change application readiness. A separate compiled-agent health check returned
`ready`.

## 12. Evidence

- `docs/evidence/stage-8j/task-04/results.json`
- `docs/evidence/stage-8j/task-04/agent-build.log`
- `docs/evidence/stage-8j/task-04/managed-service.log`
- `docs/evidence/stage-8j/task-04/production-compose.yaml`
- `docs/evidence/stage-8j/task-04/operational.log`
- `docs/evidence/stage-8j/task-04/agent-health.json`
- `docs/evidence/stage-8j/task-04/agent-invalid-token.json`
- `docs/evidence/stage-8j/task-04/security-checks.log`
- `docs/evidence/stage-8j/task-04/application-build.log`
- `docs/evidence/stage-8j/task-04/local-health.json`
- `docs/evidence/stage-8j/task-04/local-container-refresh.log`

## 13. Exact remaining operational limitations

- No production host, production secret, production deployment/migration/restoration, real off-site
  transfer, external email, push, merge, or release tag occurred.
- The exact production host distribution, systemd version, firewall rules, storage mount, and real
  credential provisioning still require operator verification before deployment.
- The disposable managed-service test ran on Linux arm64; Linux x64 Node 22 syntax compatibility was
  also verified. Production-equivalent host rehearsal remains required for the actual host CPU/OS.
- Real production data counts, credential hashes, public URLs, and media comparisons require the
  approved migration/recovery rehearsal; no real personal data was used here.
- Task 05 remains responsible for additional off-site path security and legacy backup recovery.

These limitations do not replace the completed build, Linux/systemd, connectivity, operational,
notification, and security checks performed in this task.

## 14. Checklist closure

| Item                                              | Status   | Evidence                                                                                           |
| ------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| B12 — Production-compatible backup-agent build    | **PASS** | Reproducible compiled artifact, Node 22 Linux x64 syntax check, Linux arm64 managed execution.     |
| B13 — Managed systemd service and restart testing | **PASS** | Actual disposable Linux installation/start/stop/restart/crash/secret/storage tests.                |
| B14 — Production Compose connectivity             | **PASS** | Validated production configuration and actual container-to-host authenticated request.             |
| B15 — Backup-agent health endpoint                | **PASS** | Authenticated ready/not-ready/invalid-token/storage-failure responses and application integration. |

Automatic production backup scheduling remains disabled until the operational approvals in
`docs/operations/backup-agent-production.md` are complete.
