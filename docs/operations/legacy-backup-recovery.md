# Legacy AES-CBC Backup Recovery and Conversion

**Scope:** operator-only recovery of pre-GCM backup artifacts. This is not an application endpoint and
does not authorize production restoration. Use synthetic fixtures for validation. Never decrypt or
convert a real archive without the institution's approved incident/recovery authorization.

## Supported legacy format

The supported historical format is an OpenSSL `enc` container with:

- cipher: AES-256-CBC;
- salted key derivation: PBKDF2 with 600,000 iterations;
- plaintext payload: the same `backup-<id>/` directory with `database.sql`, `media.tar.gz`,
  `backup.properties`, and `SHA256SUMS` used by the current backup set.

The file begins with the OpenSSL `Salted__` marker. CBC provides confidentiality but **not**
authenticated integrity. It is not equivalent to the current AES-256-GCM archive format and must not
be labeled trusted solely because decryption succeeds.

## Trusted provenance

Create a protected JSON provenance file outside the archive. It must include:

```json
{
  "sourceArtifactName": "backup-legacy-2025-01-01.enc",
  "sourceSha256": "<64 lowercase hex characters>",
  "format": "legacy-openssl-aes-256-cbc-pbkdf2-600000",
  "trusted": true,
  "approvalReference": "<approved incident or recovery reference>",
  "expectedDatabaseSqlSha256": "<optional independent checksum>",
  "expectedMediaTarGzSha256": "<optional independent checksum>"
}
```

The source name and source SHA-256 must match. `trusted` must be explicitly `true` with a nonempty
approval reference. Missing, mismatched, or untrusted provenance is rejected for operator review.
Optional expected database/media checksums are compared independently when supplied.

## Inspect and convert

From a trusted release checkout after `npm ci` and `npm run build:backup-agent`:

```sh
node dist/backup-agent/legacy-backup-convert.js \
  --input /absolute/protected/legacy-backup.enc \
  --output /absolute/protected/converted-backup.enc \
  --legacy-passphrase-file /absolute/protected/legacy_passphrase \
  --current-passphrase-file /absolute/protected/current_gcm_passphrase \
  --provenance /absolute/protected/provenance.json \
  --inspect
```

The inspect output identifies the supported legacy format, source identity, approval reference, and
that the encryption is unauthenticated CBC. It does not produce plaintext.

After operator review, run the same command without `--inspect` to convert. The converter:

1. preserves the original encrypted artifact unchanged;
2. decrypts with the established OpenSSL AES-256-CBC/PBKDF2 procedure into a restricted temporary
   workspace;
3. validates the outer archive names/types and the media archive names/types;
4. enforces `LEGACY_MAX_ARCHIVE_BYTES` (default 512 MiB),
   `LEGACY_MAX_EXTRACTED_BYTES` (default 2 GiB), and `LEGACY_MAX_MEDIA_ENTRIES` (default 100,000);
5. rejects absolute paths, `..`, symlinks, hardlinks, devices, duplicate/unexpected entries, and
   incomplete payloads;
6. independently verifies supplied payload checksums and the internal `SHA256SUMS` using
   `scripts/verify-backup.sh`;
7. re-encrypts the validated payload with AES-256-GCM and a scrypt-derived key;
8. decrypts and re-extracts the output to compare the payload manifest;
9. writes a `0600` metadata sidecar containing source identity, approval reference, timestamps,
   conversion checksum, and verification result;
10. removes temporary plaintext in a `finally` cleanup path.

The output is published without overwriting an existing file. A failed verification removes the new
output. The source legacy archive is never automatically deleted.

## Isolated validation

Do not import converted SQL into the primary database. Restore only into an explicitly disposable
Compose project using the existing confirmed drill procedure. Compare representative synthetic
password hashes, credential payload/signature hashes, public IDs, row counts, and media checksums.

For local validation, the converted GCM archive may be submitted to a disposable agent import/verify
endpoint. This proves format acceptance and archive verification without executing SQL:

```sh
curl --config /tmp/disposable-agent-auth.conf \
  -X POST -H 'Content-Type: application/octet-stream' \
  -H 'x-backup-filename: converted-backup.enc' \
  --data-binary @/absolute/protected/converted-backup.enc \
  http://127.0.0.1:3220/v1/import
```

## Rejection and cleanup

The converter rejects:

- an incorrect legacy passphrase or malformed ciphertext;
- a current GCM or unknown archive presented as legacy;
- missing/mismatched `trusted:false` provenance;
- an oversized archive or extraction;
- unsafe archive entries or malformed payloads;
- an existing output or metadata path.

If provenance or independent integrity evidence is unavailable, stop and escalate to the operator or
incident owner. Do not silently upgrade an unverified archive to trusted status. Do not include
private signing keys in an ordinary database/media archive; the strict payload allowlist contains
only `database.sql`, `media.tar.gz`, `backup.properties`, and `SHA256SUMS`.
