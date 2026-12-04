# Backup and Restore Runbook

## Scope

The checked-in utilities back up MariaDB and the Compose media volume together. They require an
explicit Compose project and absolute directory. They never infer a destination, overwrite an
existing backup directory, or restore without an exact disposable-project confirmation. The scripts
support both `MARIADB_PASSWORD` and the production `MARIADB_PASSWORD_FILE` secret style.

The signing key is excluded by design. Back it up separately with
`scripts/backup-signing-key.sh` using an encryption passphrase stored away from the archive.

## Create and verify a backup

Run from the repository root on a host with Docker Compose, `shasum` (or the platform equivalent),
and permission to read the project’s containers and volumes:

```sh
./scripts/backup.sh --project hau-soc-badging --output /absolute/secure/path/backup-2026-08-23
./scripts/verify-backup.sh --input /absolute/secure/path/backup-2026-08-23
```

The output contains `database.sql`, `media.tar.gz`, `backup.properties`, and `SHA256SUMS`. Store the
directory encrypted with access controls appropriate for student and credential data. The SQL dump
contains private data even though application logs do not.

## Restore drill

Create a clean, isolated Compose project with its own ports, credentials, and volumes. Start its
database and media initialization services, then restore only after confirming the exact project
name:

```sh
./scripts/restore.sh \
  --project hau_soc_restore_drill \
  --input /absolute/secure/path/backup-2026-08-23 \
  --confirm-disposable hau_soc_restore_drill
```

The restore verifies checksums before changing the target, imports MariaDB, clears only the
confirmed target project’s media volume, and extracts the media archive. Never use the restore
command against production directly. Validate on a disposable target, schedule an approved outage,
and use a reviewed recovery procedure for a production incident.

## Verification checklist

- Run `verify-backup.sh` before and after transport.
- Compare counts for users, classes, students, badge issuances, notification deliveries, and audits.
- Compare representative opaque public IDs and credential JSON checksums.
- Resolve representative `image_path`/media references through the restored web service.
- Start the restored web and worker, then verify `/api/health` reports database readiness and a
  fresh worker heartbeat.
- Record backup time, operator, source release, restore target, results, and deletion date.

The automated disposable drill is `sh scripts/backup-restore.test.sh`. It creates and removes its
own Compose project and verifies representative users, classes, students, issuances, notifications,
audits, public IDs, and media content.

## Managed backup agent

Production application-driven backups use the compiled host agent, not an arbitrary shell from the
web or worker containers. Follow `docs/operations/backup-agent-production.md` for the reproducible
build, dedicated identity, secret provisioning, restricted Compose bridge, systemd lifecycle, and
health checks.

- Build with `npm run build:backup-agent`; the service runs
  `/usr/bin/node /opt/hau-soc/agent/backup-agent.js`.
- Authenticate every agent operation with the shared file-provisioned bearer token.
- Check `GET /v1/health` before backup operations. HTTP 200 means ready, HTTP 503 means reachable but
  not ready, HTTP 401 means client authentication is wrong, and a connection failure means the agent
  or network path is unavailable.
- The web and worker must never receive the Docker socket. Only the dedicated host agent belongs to
  the highly privileged `docker` group.
- Interrupted writes use atomic `.partial` files and never appear as completed backups. Failed agent
  requests produce failed application jobs, not successful ones.
- Automatic scheduling remains disabled until storage, encryption, retention, connectivity, and an
  isolated restoration have been explicitly approved.

The Task 04 disposable validations are `scripts/backup-agent-systemd.test.sh` and
`scripts/backup-agent-operational.test.sh`. They use synthetic data and remove their generated
secrets, archives, containers, projects, and volumes. Do not run the systemd test on macOS or against
a production host.
