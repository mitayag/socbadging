# Protected migration rehearsal backups

The database dump, media archive and signing key are stored outside Git at `/tmp/s8j-protected-backup/` because the dump contains password hashes and the key is secret.

Files:

- `s8j-baseline.sql.gz`
- `s8j-media.tar.gz`
- `s8j-protected-signing-key.json` (mode 600)

Checksums: `protected-checksums.sha256` in this directory.
