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

## Off-site replication and recovery

The approved off-site destination is configured only in the host agent environment. It must be a
dedicated absolute directory outside the primary backup root, owned by `hau-backup`, mode `0700`, and
listed in a reviewed systemd `ReadWritePaths` drop-in. The application cannot select or override the
path.

A local backup succeeds independently of off-site replication. Off-site success is recorded only
after the destination copy's SHA-256 matches the source and the final file is re-verified. Existing
recovery points are never overwritten. Repeated failures use the normal notification cooldown, and
the local encrypted artifact remains available for retry.

To verify an off-site recovery point:

1. Confirm agent health reports `offsite:"ready"` and no off-site failure code.
2. Confirm the source and destination artifacts have the same SHA-256 checksum and the destination
   metadata sidecar exists.
3. In a disposable environment, remove or isolate the local artifact and run an off-site drill. The
   agent uses only the destination copy, verifies its checksum, decrypts it, and restores into the
   confirmed disposable Compose project.
4. Compare synthetic password hashes, credential payload/signature hashes, public IDs, and media
   checksums against the source fixture.
5. Do not treat a local success as proof of off-site success, and never restore an off-site copy
   directly over production.

The Task 05 disposable validation is `scripts/backup-offsite-legacy-operational.test.sh`. It also
exercises traversal, symlink, permission, overlap, missing-capacity, overwrite, retry, and integrity
cases with synthetic data.

## Legacy AES-CBC recovery and conversion

Pre-GCM archives used OpenSSL AES-256-CBC/PBKDF2 with 600,000 iterations. CBC does not authenticate
ciphertext, so a successfully decrypted legacy archive must not be treated as equivalent to the
current AES-256-GCM format. Use the operator-only procedure in
`docs/operations/legacy-backup-recovery.md`.

The converter requires trusted provenance, the source artifact SHA-256, the correct legacy
passphrase, and the current GCM passphrase. It decrypts into a restricted temporary workspace,
enforces outer/media archive size and entry limits, rejects traversal and symlink/hardlink entries,
verifies internal checksums, optionally checks independent payload checksums, re-encrypts with
AES-256-GCM, verifies the round trip, records conversion metadata, and removes the temporary
plaintext. It preserves the original legacy artifact and does not automatically delete it.

Legacy archives without trusted provenance or matching integrity evidence are classified untrusted
and require operator review. Never import archived SQL into the primary database; use only a
confirmed disposable target.
