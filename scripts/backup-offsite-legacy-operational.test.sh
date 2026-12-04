#!/bin/sh
set -eu

# Disposable Task 05 validation: real Docker projects, real encrypted replication,
# isolated restoration from the off-site copy, and synthetic legacy CBC conversion.
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
WORK=$(mktemp -d)
SOURCE_PROJECT=hau_task05_backup
DRILL_PROJECT=hau_task05_drill
MAILPIT_CONTAINER=hau-task05-mailpit
AGENT_PIDS=""
TOKEN=task05-synthetic-token-with-at-least-32-characters
PASSPHRASE=task05-synthetic-current-gcm-passphrase
LEGACY_PASSPHRASE=task05-synthetic-legacy-cbc-passphrase
BASE=http://127.0.0.1
EVIDENCE="$ROOT/docs/evidence/stage-8j/task-05"

cleanup() {
  for pid in $AGENT_PIDS; do kill "$pid" >/dev/null 2>&1 || true; done
  docker stop "$MAILPIT_CONTAINER" >/dev/null 2>&1 || true
  docker compose -p "$SOURCE_PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true
  docker compose -p "$DRILL_PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

json_value() {
  node -e '
    const fs = require("fs");
    const value = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const path = process.argv[2].split(".");
    let current = value;
    for (const key of path) current = current?.[key];
    process.stdout.write(current === undefined || current === null ? "" : String(current));
  ' "$1" "$2"
}

wait_health() {
  port="$1"
  expected="$2"
  attempt=0
  while :; do
    code=$(curl -sS -o "$WORK/health-$port.json" -w '%{http_code}' --config "$WORK/auth.conf" "$BASE:$port/v1/health" || true)
    if [ "$code" = "$expected" ]; then return 0; fi
    attempt=$((attempt + 1))
    [ "$attempt" -lt 60 ] || { cat "$WORK/agent-$port.log"; return 1; }
    sleep 1
  done
}

start_agent() {
  port="$1"
  backup_root="$2"
  offsite="$3"
  minimum="$4"
  mkdir -p -m 0700 "$backup_root"
  BACKUP_ROOT="$backup_root" \
  BACKUP_PROJECT="$SOURCE_PROJECT" \
  BACKUP_DRILL_PROJECT="$DRILL_PROJECT" \
  BACKUP_PASSPHRASE_FILE="$WORK/passphrase" \
  BACKUP_AGENT_TOKEN="$TOKEN" \
  BACKUP_AGENT_HOST=127.0.0.1 \
  BACKUP_AGENT_PORT="$port" \
  BACKUP_MIN_FREE_BYTES=1 \
  BACKUP_OFFSITE_DIR="$offsite" \
  BACKUP_OFFSITE_MIN_FREE_BYTES="$minimum" \
  node "$ROOT/dist/backup-agent/backup-agent.js" > "$WORK/agent-$port.log" 2>&1 &
  AGENT_PIDS="$AGENT_PIDS $!"
}

start_project() {
  project="$1"
  port="$2"
  export DB_HOST_PORT="$port"
  docker compose -p "$project" up -d --build db migrate media-init >/dev/null
  migration_exit=$(docker wait "${project}-migrate-1")
  [ "$migration_exit" = "0" ] || { docker compose -p "$project" logs migrate; exit 1; }
  attempt=0
  until docker compose -p "$project" exec -T db healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 60 ] || exit 1
    sleep 1
  done
}

sql() {
  project="$1"
  statement="$2"
  docker compose -p "$project" exec -T db sh -lc \
    'mariadb -N -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE" -e "$1"' _ "$statement"
}

cd "$ROOT"
mkdir -p "$EVIDENCE"
npm run build:backup-agent
mkdir -m 0700 "$WORK/artifacts-main" "$WORK/artifacts-missing" "$WORK/artifacts-storage" "$WORK/artifacts-traversal" "$WORK/artifacts-symlink" "$WORK/artifacts-perms" "$WORK/artifacts-overlap" "$WORK/offsite" "$WORK/offsite-perms" "$WORK/legacy-payload" "$WORK/legacy-tmp"
printf '%s\n' "$PASSPHRASE" > "$WORK/passphrase"
printf '%s\n' "$LEGACY_PASSPHRASE" > "$WORK/legacy-passphrase"
printf '%s\n' 'task05-wrong-legacy-passphrase' > "$WORK/wrong-legacy-passphrase"
printf '%s\n' "header = \"Authorization: Bearer $TOKEN\"" > "$WORK/auth.conf"
chmod 0600 "$WORK/passphrase" "$WORK/legacy-passphrase" "$WORK/wrong-legacy-passphrase" "$WORK/auth.conf"
chmod 0755 "$WORK/offsite-perms"
ln -s "$WORK/offsite" "$WORK/offsite-link"
mkdir -m 0700 "$WORK/overlap-root"
mkdir -m 0700 "$WORK/overlap-root/offsite"

export MARIADB_DATABASE=badging
export MARIADB_USER=badging
export MARIADB_PASSWORD=task05-disposable-db
export MARIADB_ROOT_PASSWORD=task05-disposable-root
export DATABASE_URL=mysql://badging:task05-disposable-db@db:3306/badging
export APP_URL=http://127.0.0.1:3000
export SIGNING_PRIVATE_KEY_FILE="$WORK/unused-signing-key"
printf '%s\n' '{"privateKeyMultibase":"not-used"}' > "$SIGNING_PRIVATE_KEY_FILE"
chmod 0600 "$SIGNING_PRIVATE_KEY_FILE"

start_project "$SOURCE_PROJECT" 3333
start_project "$DRILL_PROJECT" 3334

sql "$SOURCE_PROJECT" "
INSERT INTO users
  (id, name, email, normalized_email, password_hash, role, status, session_version, created_at, updated_at)
VALUES
  ('task05-faculty', 'Task05 Faculty', 'task05-faculty@example.test', 'task05-faculty@example.test', 'task05-synthetic-password-hash', 'FACULTY', 'ACTIVE', 0, NOW(3), NOW(3));
INSERT INTO classes
  (id, owner_user_id, course_code, title, section, term, academic_year, status, created_at, updated_at)
VALUES
  ('task05-class', 'task05-faculty', 'T05-101', 'Off-site Recovery', 'A', 'First', '2026-2027', 'ACTIVE', NOW(3), NOW(3));
INSERT INTO students
  (id, student_number, first_name, last_name, email, created_at, updated_at)
VALUES
  ('task05-student', 'TASK05-001', 'Synthetic', 'Recipient', 'task05-student@example.test', NOW(3), NOW(3));
INSERT INTO class_students (class_id, student_id, enrollment_status, created_at, updated_at)
VALUES ('task05-class', 'task05-student', 'ACTIVE', NOW(3), NOW(3));
INSERT INTO badge_templates
  (id, class_id, owner_user_id, name, description, criteria, image_path, status, created_at, updated_at)
VALUES
  ('task05-badge', 'task05-class', 'task05-faculty', 'Off-site Recovery Badge', 'Synthetic recovery fixture', 'Complete the drill', 'badges/probe.png', 'ACTIVE', NOW(3), NOW(3));
INSERT INTO badge_issuances
  (id, public_id, class_id, badge_template_id, student_id, issuer_user_id, status, issued_at, recipient_snapshot_json, achievement_snapshot_json, issuer_snapshot_json, credential_json, snapshot_version, created_at, updated_at)
VALUES
  ('task05-issuance', 'task05-public-credential-id', 'task05-class', 'task05-badge', 'task05-student', 'task05-faculty', 'ACTIVE', NOW(3), '{}', '{}', '{}', '{\"proof\":{\"type\":\"DataIntegrityProof\",\"cryptosuite\":\"eddsa-rdfc-2022\",\"proofValue\":\"zTask05SyntheticSignature\"}}', 1, NOW(3), NOW(3));
INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, context_json, created_at)
VALUES ('task05-audit', 'task05-faculty', 'badge.issued', 'badge_issuance', 'task05-issuance', '{}', NOW(3));
"
docker run --rm -v "${SOURCE_PROJECT}_media_data:/media" alpine:3.22 sh -lc \
  'mkdir -p /media/badges && printf "task05-synthetic-artwork-bytes" > /media/badges/probe.png'

SOURCE_PASSWORD_HASH=$(sql "$SOURCE_PROJECT" "SELECT SHA2(password_hash,256) FROM users WHERE id='task05-faculty';")
SOURCE_CREDENTIAL_HASH=$(sql "$SOURCE_PROJECT" "SELECT SHA2(credential_json,256) FROM badge_issuances WHERE id='task05-issuance';")
SOURCE_SIGNATURE=$(sql "$SOURCE_PROJECT" "SELECT JSON_UNQUOTE(JSON_EXTRACT(credential_json,'$.proof.proofValue')) FROM badge_issuances WHERE id='task05-issuance';")
SOURCE_PUBLIC_ID=$(sql "$SOURCE_PROJECT" "SELECT public_id FROM badge_issuances WHERE id='task05-issuance';")
SOURCE_MEDIA_HASH=$(docker run --rm -v "${SOURCE_PROJECT}_media_data:/media:ro" alpine:3.22 sh -lc 'sha256sum /media/badges/probe.png | cut -d" " -f1')

start_agent 3220 "$WORK/artifacts-main" "$WORK/offsite" 1
start_agent 3221 "$WORK/artifacts-missing" "$WORK/missing-offsite" 1
start_agent 3222 "$WORK/artifacts-storage" "$WORK/offsite" 9007199254740991
start_agent 3223 "$WORK/artifacts-traversal" "$WORK/offsite/../offsite" 1
start_agent 3224 "$WORK/artifacts-symlink" "$WORK/offsite-link" 1
start_agent 3225 "$WORK/artifacts-perms" "$WORK/offsite-perms" 1
start_agent 3226 "$WORK/overlap-root" "$WORK/overlap-root/offsite" 1

docker run --rm -d --name "$MAILPIT_CONTAINER" \
  -p 127.0.0.1:1027:1025 -p 127.0.0.1:8027:8025 axllent/mailpit:v1.27 >/dev/null

wait_health 3220 200
wait_health 3221 503
wait_health 3222 503
wait_health 3223 503
wait_health 3224 503
wait_health 3225 503
wait_health 3226 503
[ "$(json_value "$WORK/health-3221.json" offsiteFailureCode)" = "OFFSITE_UNAVAILABLE" ]
[ "$(json_value "$WORK/health-3222.json" offsiteFailureCode)" = "OFFSITE_INSUFFICIENT_STORAGE" ]
[ "$(json_value "$WORK/health-3223.json" offsiteFailureCode)" = "OFFSITE_PATH_TRAVERSAL" ]
[ "$(json_value "$WORK/health-3224.json" offsiteFailureCode)" = "OFFSITE_SYMLINK" ]
[ "$(json_value "$WORK/health-3225.json" offsiteFailureCode)" = "OFFSITE_PERMISSIONS" ]
[ "$(json_value "$WORK/health-3226.json" offsiteFailureCode)" = "OFFSITE_OVERLAPS_BACKUP_ROOT" ]
cat > "$EVIDENCE/path-security-results.json" <<EOF
{
  "authorizedDestination": "$(json_value "$WORK/health-3220.json" checks.offsite)",
  "traversal": "$(json_value "$WORK/health-3223.json" offsiteFailureCode)",
  "symlink": "$(json_value "$WORK/health-3224.json" offsiteFailureCode)",
  "permissions": "$(json_value "$WORK/health-3225.json" offsiteFailureCode)",
  "overlap": "$(json_value "$WORK/health-3226.json" offsiteFailureCode)",
  "missing": "$(json_value "$WORK/health-3221.json" offsiteFailureCode)",
  "insufficientCapacity": "$(json_value "$WORK/health-3222.json" offsiteFailureCode)"
}
EOF
printf 'PASS: authorized destination ready; traversal, symlink, permissions, overlap, missing, and capacity failures reported safely\n'

curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' -d '{}' \
  "$BASE:3220/v1/backups" > "$WORK/main-backup.json"
ARTIFACT=$(json_value "$WORK/main-backup.json" artifactName)
SOURCE_CHECKSUM=$(json_value "$WORK/main-backup.json" checksumSha256)
OFFSITE_STATUS=$(json_value "$WORK/main-backup.json" offsiteReplication.status)
[ "$OFFSITE_STATUS" = "replicated" ]
[ "$SOURCE_CHECKSUM" = "$(sha256_file "$WORK/artifacts-main/$ARTIFACT")" ]
[ "$SOURCE_CHECKSUM" = "$(sha256_file "$WORK/offsite/$ARTIFACT")" ]
[ "$(node -e 'const fs=require("fs");process.stdout.write(String(fs.statSync(process.argv[1]).mode & 0o777))' "$WORK/offsite/$ARTIFACT")" = "384" ]
[ -f "$WORK/offsite/$ARTIFACT.metadata.json" ]
printf '{"artifactName":"%s"}\n' "$ARTIFACT" > "$WORK/verify.json"
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' --data-binary @"$WORK/verify.json" \
  "$BASE:3220/v1/verify" | grep -q '"verified":true'
cp "$WORK/main-backup.json" "$EVIDENCE/offsite-replication-result.json"
printf 'PASS: encrypted replication checksum, permissions, metadata, and source verification\n'

cp "$WORK/artifacts-main/$ARTIFACT" "$WORK/artifacts-main/backup-protected-task05.enc"
printf 'different-protected-content' > "$WORK/offsite/backup-protected-task05.enc"
PROTECTED_BEFORE=$(sha256_file "$WORK/offsite/backup-protected-task05.enc")
code=$(curl -sS -o "$WORK/overwrite.json" -w '%{http_code}' --config "$WORK/auth.conf" -X POST \
  -H 'Content-Type: application/json' -d '{"artifactName":"backup-protected-task05.enc"}' \
  "$BASE:3220/v1/offsite/replicate")
[ "$code" = "500" ]
grep -q 'already exists and does not match' "$WORK/overwrite.json"
[ "$PROTECTED_BEFORE" = "$(sha256_file "$WORK/offsite/backup-protected-task05.enc")" ]
rm "$WORK/offsite/backup-protected-task05.enc"
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' -d '{"artifactName":"backup-protected-task05.enc"}' \
  "$BASE:3220/v1/offsite/replicate" > "$WORK/retry-one.json"
[ "$(json_value "$WORK/retry-one.json" status)" = "replicated" ]
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' -d '{"artifactName":"backup-protected-task05.enc"}' \
  "$BASE:3220/v1/offsite/replicate" > "$WORK/retry-two.json"
[ "$(json_value "$WORK/retry-two.json" status)" = "already_replicated" ]
rm "$WORK/offsite/backup-protected-task05.enc"
printf 'interrupted-partial' > "$WORK/offsite/.backup-protected-task05.enc.interrupted.partial"
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' -d '{"artifactName":"backup-protected-task05.enc"}' \
  "$BASE:3220/v1/offsite/replicate" > "$WORK/retry-three.json"
[ "$(json_value "$WORK/retry-three.json" status)" = "replicated" ]
[ ! -e "$WORK/offsite/.backup-protected-task05.enc.interrupted.partial" ]
printf 'PASS: protected recovery point rejection, safe retry, and interrupted-partial cleanup\n'

MAIL_BEFORE=$(curl -sS http://127.0.0.1:8027/api/v1/messages | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>process.stdout.write(String(JSON.parse(d).messages.length)))')
mv "$WORK/artifacts-main/$ARTIFACT" "$WORK/moved-local.enc"
printf '{"artifactName":"%s","checksumSha256":"%s"}\n' "$ARTIFACT" "$SOURCE_CHECKSUM" > "$WORK/offsite-drill.json"
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' --data-binary @"$WORK/offsite-drill.json" \
  "$BASE:3220/v1/offsite/drills" > "$WORK/offsite-drill-result.json"
[ "$(json_value "$WORK/offsite-drill-result.json" restored)" = "true" ]
[ "$(json_value "$WORK/offsite-drill-result.json" source)" = "offsite" ]
[ "$(json_value "$WORK/offsite-drill-result.json" checksumSha256)" = "$SOURCE_CHECKSUM" ]
DRILL_PASSWORD_HASH=$(sql "$DRILL_PROJECT" "SELECT SHA2(password_hash,256) FROM users WHERE id='task05-faculty';")
DRILL_CREDENTIAL_HASH=$(sql "$DRILL_PROJECT" "SELECT SHA2(credential_json,256) FROM badge_issuances WHERE id='task05-issuance';")
DRILL_SIGNATURE=$(sql "$DRILL_PROJECT" "SELECT JSON_UNQUOTE(JSON_EXTRACT(credential_json,'$.proof.proofValue')) FROM badge_issuances WHERE id='task05-issuance';")
DRILL_PUBLIC_ID=$(sql "$DRILL_PROJECT" "SELECT public_id FROM badge_issuances WHERE id='task05-issuance';")
DRILL_MEDIA_HASH=$(docker run --rm -v "${DRILL_PROJECT}_media_data:/media:ro" alpine:3.22 sh -lc 'sha256sum /media/badges/probe.png | cut -d" " -f1')
[ "$DRILL_PASSWORD_HASH" = "$SOURCE_PASSWORD_HASH" ]
[ "$DRILL_CREDENTIAL_HASH" = "$SOURCE_CREDENTIAL_HASH" ]
[ "$DRILL_SIGNATURE" = "$SOURCE_SIGNATURE" ]
[ "$DRILL_PUBLIC_ID" = "$SOURCE_PUBLIC_ID" ]
[ "$DRILL_MEDIA_HASH" = "$SOURCE_MEDIA_HASH" ]
MAIL_AFTER=$(curl -sS http://127.0.0.1:8027/api/v1/messages | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>process.stdout.write(String(JSON.parse(d).messages.length)))')
[ "$MAIL_BEFORE" = "$MAIL_AFTER" ]
mv "$WORK/moved-local.enc" "$WORK/artifacts-main/$ARTIFACT"
cat > "$EVIDENCE/offsite-restoration-result.json" <<EOF
{
  "restored": true,
  "source": "offsite",
  "artifactName": "$ARTIFACT",
  "checksumSha256": "$SOURCE_CHECKSUM",
  "passwordHashMatch": true,
  "credentialPayloadHashMatch": true,
  "credentialSignatureMatch": true,
  "publicIdMatch": true,
  "artworkChecksumMatch": true,
  "sourcePasswordHash": "$SOURCE_PASSWORD_HASH",
  "sourceCredentialHash": "$SOURCE_CREDENTIAL_HASH",
  "sourceSignature": "$SOURCE_SIGNATURE",
  "sourcePublicId": "$SOURCE_PUBLIC_ID",
  "sourceMediaHash": "$SOURCE_MEDIA_HASH"
}
EOF
printf 'PASS: actual restoration from the off-site copy preserved database, credential, signature, public ID, and media hashes without email replay\n'

"$ROOT/scripts/backup.sh" --project "$SOURCE_PROJECT" --output "$WORK/legacy-payload/backup-legacy-task05"
tar -czf "$WORK/legacy-payload.tar.gz" -C "$WORK/legacy-payload" backup-legacy-task05
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -in "$WORK/legacy-payload.tar.gz" \
  -out "$WORK/legacy-task05.enc" -pass "file:$WORK/legacy-passphrase"
LEGACY_SOURCE_HASH=$(sha256_file "$WORK/legacy-task05.enc")
LEGACY_DB_HASH=$(sha256_file "$WORK/legacy-payload/backup-legacy-task05/database.sql")
LEGACY_MEDIA_HASH=$(sha256_file "$WORK/legacy-payload/backup-legacy-task05/media.tar.gz")
cat > "$WORK/provenance.json" <<EOF
{
  "sourceArtifactName": "legacy-task05.enc",
  "sourceSha256": "$LEGACY_SOURCE_HASH",
  "format": "legacy-openssl-aes-256-cbc-pbkdf2-600000",
  "trusted": true,
  "approvalReference": "TASK05-SYNTHETIC-APPROVAL",
  "expectedDatabaseSqlSha256": "$LEGACY_DB_HASH",
  "expectedMediaTarGzSha256": "$LEGACY_MEDIA_HASH"
}
EOF
chmod 0600 "$WORK/provenance.json"

node "$ROOT/dist/backup-agent/legacy-backup-convert.js" --input "$WORK/legacy-task05.enc" \
  --output "$WORK/legacy-converted-task05.enc" --legacy-passphrase-file "$WORK/legacy-passphrase" \
  --current-passphrase-file "$WORK/passphrase" --provenance "$WORK/provenance.json" --inspect > "$WORK/legacy-inspect.json"
grep -q 'legacy-openssl-aes-256-cbc-pbkdf2-600000' "$WORK/legacy-inspect.json"
TMPDIR="$WORK/legacy-tmp" node "$ROOT/dist/backup-agent/legacy-backup-convert.js" \
  --input "$WORK/legacy-task05.enc" --output "$WORK/legacy-converted-task05.enc" \
  --legacy-passphrase-file "$WORK/legacy-passphrase" --current-passphrase-file "$WORK/passphrase" \
  --provenance "$WORK/provenance.json" > "$WORK/legacy-conversion.json"
[ "$LEGACY_SOURCE_HASH" = "$(sha256_file "$WORK/legacy-task05.enc")" ]
[ "$(head -c 7 "$WORK/legacy-converted-task05.enc")" = "S8JGCM1" ]
[ -f "$WORK/legacy-converted-task05.enc.metadata.json" ]
[ -z "$(find "$WORK/legacy-tmp" -mindepth 1 -print -quit)" ]
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/octet-stream' \
  -H 'x-backup-filename: legacy-converted-task05.enc' --data-binary @"$WORK/legacy-converted-task05.enc" \
  "$BASE:3220/v1/import" > "$WORK/imported-legacy.json"
[ "$(json_value "$WORK/imported-legacy.json" artifactName)" = "legacy-converted-task05.enc" ]
printf '{"artifactName":"legacy-converted-task05.enc"}\n' > "$WORK/verify-converted.json"
curl -sS --config "$WORK/auth.conf" -X POST -H 'Content-Type: application/json' --data-binary @"$WORK/verify-converted.json" \
  "$BASE:3220/v1/verify" | grep -q '"verified":true'
cp "$WORK/legacy-inspect.json" "$EVIDENCE/legacy-inspection-result.json"
cp "$WORK/legacy-conversion.json" "$EVIDENCE/legacy-conversion-result.json"
printf 'PASS: legacy inspection, controlled CBC-to-GCM conversion, original preservation, and GCM verification\n'

if node "$ROOT/dist/backup-agent/legacy-backup-convert.js" --input "$WORK/legacy-task05.enc" \
  --output "$WORK/legacy-wrong.enc" --legacy-passphrase-file "$WORK/wrong-legacy-passphrase" \
  --current-passphrase-file "$WORK/passphrase" --provenance "$WORK/provenance.json" >/dev/null 2>"$WORK/wrong.log"; then
  echo "Wrong legacy passphrase was accepted" >&2
  exit 1
fi
[ ! -e "$WORK/legacy-wrong.enc" ]
sed 's/"trusted": true/"trusted": false/' "$WORK/provenance.json" > "$WORK/provenance-untrusted.json"
chmod 0600 "$WORK/provenance-untrusted.json"
if node "$ROOT/dist/backup-agent/legacy-backup-convert.js" --input "$WORK/legacy-task05.enc" \
  --output "$WORK/legacy-untrusted.enc" --legacy-passphrase-file "$WORK/legacy-passphrase" \
  --current-passphrase-file "$WORK/passphrase" --provenance "$WORK/provenance-untrusted.json" >/dev/null 2>"$WORK/untrusted.log"; then
  echo "Untrusted legacy provenance was accepted" >&2
  exit 1
fi
grep -q 'UNTRUSTED_LEGACY_ARCHIVE' "$WORK/untrusted.log"
if LEGACY_MAX_ARCHIVE_BYTES=10 node "$ROOT/dist/backup-agent/legacy-backup-convert.js" \
  --input "$WORK/legacy-task05.enc" --output "$WORK/legacy-size.enc" \
  --legacy-passphrase-file "$WORK/legacy-passphrase" --current-passphrase-file "$WORK/passphrase" \
  --provenance "$WORK/provenance.json" >/dev/null 2>"$WORK/size.log"; then
  echo "Legacy archive size limit was not enforced" >&2
  exit 1
fi
printf 'Salted__malformed-legacy-content' > "$WORK/legacy-malformed.enc"
MALFORMED_HASH=$(sha256_file "$WORK/legacy-malformed.enc")
cat > "$WORK/provenance-malformed.json" <<EOF
{"sourceArtifactName":"legacy-malformed.enc","sourceSha256":"$MALFORMED_HASH","format":"legacy-openssl-aes-256-cbc-pbkdf2-600000","trusted":true,"approvalReference":"TASK05-SYNTHETIC-APPROVAL"}
EOF
if node "$ROOT/dist/backup-agent/legacy-backup-convert.js" --input "$WORK/legacy-malformed.enc" \
  --output "$WORK/legacy-malformed-out.enc" --legacy-passphrase-file "$WORK/legacy-passphrase" \
  --current-passphrase-file "$WORK/passphrase" --provenance "$WORK/provenance-malformed.json" >/dev/null 2>"$WORK/malformed.log"; then
  echo "Malformed legacy archive was accepted" >&2
  exit 1
fi
printf 'PASS: wrong passphrase, untrusted provenance, size limit, and malformed legacy archive rejected\n'

python3 - "$WORK" <<'PY'
import io, json, os, sys, tarfile
work = sys.argv[1]
path = os.path.join(work, "legacy-unsafe.tar.gz")
with tarfile.open(path, "w:gz") as archive:
    directory = tarfile.TarInfo("backup-unsafe")
    directory.type = tarfile.DIRTYPE
    directory.mode = 0o700
    archive.addfile(directory)
    for name, data in {
        "media.tar.gz": b"not-a-media-archive",
        "backup.properties": b"format=hau-soc-backup-v1\nproject=unsafe\n",
        "SHA256SUMS": b"",
    }.items():
        info = tarfile.TarInfo(f"backup-unsafe/{name}")
        info.size = len(data)
        info.mode = 0o600
        archive.addfile(info, io.BytesIO(data))
    link = tarfile.TarInfo("backup-unsafe/database.sql")
    link.type = tarfile.SYMTYPE
    link.linkname = "/etc/passwd"
    link.mode = 0o600
    archive.addfile(link)
PY
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -in "$WORK/legacy-unsafe.tar.gz" \
  -out "$WORK/legacy-unsafe.enc" -pass "file:$WORK/legacy-passphrase"
UNSAFE_HASH=$(sha256_file "$WORK/legacy-unsafe.enc")
cat > "$WORK/provenance-unsafe.json" <<EOF
{"sourceArtifactName":"legacy-unsafe.enc","sourceSha256":"$UNSAFE_HASH","format":"legacy-openssl-aes-256-cbc-pbkdf2-600000","trusted":true,"approvalReference":"TASK05-SYNTHETIC-APPROVAL"}
EOF
if node "$ROOT/dist/backup-agent/legacy-backup-convert.js" --input "$WORK/legacy-unsafe.enc" \
  --output "$WORK/legacy-unsafe-out.enc" --legacy-passphrase-file "$WORK/legacy-passphrase" \
  --current-passphrase-file "$WORK/passphrase" --provenance "$WORK/provenance-unsafe.json" >/dev/null 2>"$WORK/unsafe.log"; then
  echo "Unsafe legacy archive entry was accepted" >&2
  exit 1
fi
grep -q 'Unsafe archive entry type' "$WORK/unsafe.log"
cat > "$EVIDENCE/legacy-recovery-results.json" <<EOF
{
  "format": "legacy-openssl-aes-256-cbc-pbkdf2-600000",
  "inspectionPassed": true,
  "controlledConversion": "passed",
  "convertedFormat": "AES-256-GCM",
  "convertedVerification": "passed",
  "originalArtifactPreserved": $([ "$LEGACY_SOURCE_HASH" = "$(sha256_file "$WORK/legacy-task05.enc")" ] && echo true || echo false),
  "wrongPassphraseRejected": true,
  "untrustedProvenanceRejected": true,
  "sizeLimitEnforced": true,
  "malformedArchiveRejected": true,
  "unsafeSymlinkEntryRejected": true,
  "temporaryPlaintextRetained": $([ -z "$(find "$WORK/legacy-tmp" -mindepth 1 -print -quit)" ] && echo false || echo true)
}
EOF
printf 'PASS: unsafe legacy archived symlink rejected\n'

export TEST_DATABASE_URL=mysql://root:root@127.0.0.1:3311/badging_stage8_test
export BACKUP_OFFSITE_OPERATIONAL_TEST=true
export BACKUP_AGENT_URL=http://127.0.0.1:3220
export BACKUP_MISSING_OFFSITE_AGENT_URL=http://127.0.0.1:3221
export BACKUP_STORAGE_OFFSITE_AGENT_URL=http://127.0.0.1:3222
export BACKUP_ARTIFACT_ROOT="$WORK/artifacts-main"
export BACKUP_EVIDENCE_DIR="$ROOT/docs/evidence/stage-8j/task-05"
export BACKUP_AGENT_TOKEN="$TOKEN"
export BACKUP_AGENT_OPERATION_TIMEOUT_MS=900000
export BACKUP_AGENT_HEALTH_TIMEOUT_MS=5000
export MAILPIT_SMTP_HOST=127.0.0.1
export MAILPIT_SMTP_PORT=1027
export MAILPIT_API_URL=http://127.0.0.1:8027

npm run test:integration -- src/modules/backup/services/backup-offsite-operational.integration.test.ts
printf 'PASS: integrated readiness and Mailpit off-site/drill notification scenarios\n'
printf 'ALL TASK 05 OPERATIONAL TESTS PASSED\n'
