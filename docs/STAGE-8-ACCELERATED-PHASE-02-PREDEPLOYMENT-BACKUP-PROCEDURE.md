# STAGE 8 ACCELERATED PHASE 2 — PRE-DEPLOYMENT BACKUP PROCEDURE

**Release target:** v1.1.0  
**Migration:** 22 → 39  
**Status:** PROCEDURE READY — NOT EXECUTED IN PHASE 2  
**Production access:** NOT PERFORMED

This procedure is the required pre-deployment backup for the v1.1.0 migration.
It is written for the production operator and release owner. Phase 2 validated
the equivalent sequence against an isolated synthetic database only.

## 1. Preconditions

- [ ] Change window approved; maintenance/read-only mode available.
- [ ] Release commit and image digests recorded.
- [ ] Current production migration count confirmed as **22**.
- [ ] Local rehearsal evidence reviewed:
      `docs/evidence/stage-8j/accelerated-phase-02/comparison.json`.
- [ ] Backup agent healthy and authenticated; off-site destination reachable.
- [ ] Encryption key custody and restore operator available (dual control).
- [ ] Signing-key backup and media backup locations confirmed.
- [ ] No active batch issuance, revocation, roster import, or notification drain.
- [ ] Rollback owner and decision authority identified.

## 2. Record release identity

Record before changing anything:

```text
release_target: v1.1.0
source_commit: <commit>
web_image_digest: <sha256>
worker_image_digest: <sha256>
signer_image_digest: <sha256>
migrate_image_digest: <sha256>
current_migrations: 22
target_migrations: 39
backup_started_at: <UTC timestamp>
operator: <name>
```

Store this record with the backup manifest, not in Git.

## 3. Quiesce writes

1. Put the application into maintenance/read-only mode.
2. Stop the notification worker so no delivery or retry state changes.
3. Wait for in-flight issuance, revocation, import, and backup jobs to finish.
4. Confirm no active database transactions remain for those workflows.
5. Keep the signer available only if required for read-only verification; it
   must not issue new credentials during the backup window.

Do not truncate, reset, or re-seed production data.

## 4. Database backup

Use the approved backup agent or an equivalent `mariadb-dump` command with
consistent-snapshot options. Example shape:

```bash
mariadb-dump \
  --single-transaction \
  --quick \
  --routines \
  --triggers \
  --events \
  --hex-blob \
  --default-character-set=utf8mb4 \
  --databases "$PRODUCTION_DB" \
  > "backup-<timestamp>.sql"
```

Requirements:

- capture exit status and stderr;
- compute SHA-256 of the dump;
- encrypt at rest before off-site transfer;
- record database name, server version, migration count, dump size, and hash;
- never place the dump, encryption key, or credentials in the repository.

## 5. Media and signing-key backup

- Back up the media root with checksums; verify every file is readable.
- Back up the signing-key material through the approved encrypted channel.
- Record the key ID, public multikey, fingerprint, and backup hash.
- Confirm the backup is encrypted and access-controlled.
- Do not print private key material or tokens in logs.

## 6. Configuration and secret backup

- Back up production environment configuration through the secret manager.
- Record variable names and versions, not secret values.
- Confirm signer token, database URL, issuer URL, SMTP/provider settings, and
  backup-agent settings are recoverable.
- Confirm the previous release image digests are available for rollback.

## 7. Verify the backup before migration

Restore the database dump to an isolated, non-production database:

```bash
mysql "$ISOLATED_RESTORE_DB" < "backup-<timestamp>.sql"
```

Then verify:

- [ ] `prisma migrate status` reports 22 applied and 17 pending.
- [ ] User, student, class, enrollment, badge, assignment, issuance,
      notification, and audit counts match the production snapshot.
- [ ] Password hashes are preserved.
- [ ] All three credential states (ACTIVE, EXPIRED, REVOKED) are present.
- [ ] Signed credential hashes are unchanged and signatures verify.
- [ ] Media files restore with matching SHA-256 hashes.
- [ ] No historical notification is replayed by the restore.
- [ ] The isolated restore is not connected to a live worker or external mail.

The Phase 2 comparison tool can produce the pre/post evidence shape:

```bash
DATABASE_URL="$ISOLATED_RESTORE_URL" \
APP_URL="<isolated-app-url>" \
PHASE2_MEDIA_ROOT="<isolated-media-root>" \
npx tsx scripts/phase2-migration-check.ts --out pre-migration.json
```

## 8. Go/no-go

Proceed only when:

- [ ] database, media, signing-key, and configuration backups are complete;
- [ ] hashes and restore verification are recorded;
- [ ] the isolated restore passes all checks above;
- [ ] release owner and operator sign off;
- [ ] rollback authority confirms the restore path.

If any check fails, stop. Do not apply migrations.

## 9. Migration and post-check

After approval:

1. Apply migrations with `prisma migrate deploy`.
2. Record duration, exit status, and applied migration names.
3. Run the post-migration snapshot.
4. Compare counts, password hashes, credential hashes, signatures, media
   hashes, relationships, notification history, and audit history.
5. Check `/api/health`, signer readiness, and credential JSON/PDF/download/
   image/QR endpoints.
6. Keep maintenance mode until the release owner accepts the post-check.

## 10. Rollback

If migration or post-check fails:

1. Stop web, worker, and signer writes.
2. Restore the verified database backup to production.
3. Restore media and signing-key material if changed.
4. Redeploy the previous image digests.
5. Confirm migration count is back to 22 and credential signatures verify.
6. Invalidate sessions if account state changed.
7. Record the rollback decision, operator, timestamp, and evidence.

Issued credential records are historical. Do not rewrite them to make a
rollback or template edit appear consistent.

## 11. Evidence to retain

- release identity and image digests;
- backup command, exit status, size, and SHA-256;
- encryption/off-site transfer confirmation;
- isolated restore verification output;
- migration log and duration;
- pre/post comparison JSON;
- credential endpoint check output;
- health/readiness output;
- sign-off and rollback decision.
