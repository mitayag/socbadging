#!/bin/sh
set -eu

# Run only inside the disposable Linux/systemd container built from
# deploy/test/backup-agent-systemd.Dockerfile. The backup payload is synthetic;
# Docker/network operations are real inside that isolated Linux environment.

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
TOKEN_FILE=/etc/hau-soc/secrets/backup_agent_token
PASSPHRASE_FILE=/etc/hau-soc/secrets/backup_passphrase
AUTH_CONFIG=/tmp/hau-agent-auth.conf
WRONG_AUTH_CONFIG=/tmp/hau-agent-wrong-auth.conf
BASE=http://172.31.250.1:3200

pass() { printf 'PASS: %s\n' "$1"; }

[ "$(uname -s)" = "Linux" ]
[ "$(id -u)" -eq 0 ]
command -v systemctl >/dev/null
command -v docker >/dev/null
# systemd credentials require shared mount propagation in a nested test container.
mount --make-rshared /run
# Avoid overlay-on-overlay mounts in the disposable nested Docker daemon.
install -d -m 0755 /etc/docker
printf '{"storage-driver":"vfs","features":{"containerd-snapshotter":false}}\n' > /etc/docker/daemon.json
systemctl restart docker
attempt=0
until docker info >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 60 ] || { echo "Docker did not become ready" >&2; exit 1; }
  sleep 1
done

install -d -m 0700 /etc/hau-soc/secrets
printf '%s\n' 'task04-synthetic-token-with-at-least-32-characters' > "$TOKEN_FILE"
printf '%s\n' 'task04-synthetic-encryption-passphrase-not-for-production' > "$PASSPHRASE_FILE"
chmod 0600 "$TOKEN_FILE" "$PASSPHRASE_FILE"
token_before=$(sha256sum "$TOKEN_FILE" | cut -d' ' -f1)
passphrase_before=$(sha256sum "$PASSPHRASE_FILE" | cut -d' ' -f1)
"$ROOT/scripts/install-backup-agent.sh"
[ "$token_before" = "$(sha256sum "$TOKEN_FILE" | cut -d' ' -f1)" ]
[ "$passphrase_before" = "$(sha256sum "$PASSPHRASE_FILE" | cut -d' ' -f1)" ]
[ "$(stat -c '%a' "$TOKEN_FILE")" = "600" ]
[ "$(stat -c '%a' "$PASSPHRASE_FILE")" = "600" ]
[ -f /opt/hau-soc/agent/backup-agent.js ]
[ -f /opt/hau-soc/agent/backup-agent-core.js ]
[ "$(stat -c '%a' /var/lib/hau-soc-backups)" = "700" ]
pass "service installation and generated executable"

cat > /opt/hau-soc/scripts/backup.sh <<'EOF'
#!/bin/sh
set -eu
OUTPUT=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --project) PROJECT="$2"; shift 2 ;;
    --output) OUTPUT="$2"; shift 2 ;;
    *) exit 64 ;;
  esac
done
[ -n "$OUTPUT" ]
mkdir -m 700 "$OUTPUT"
printf 'CREATE TABLE task04_probe (id INT PRIMARY KEY);\nINSERT INTO task04_probe VALUES (1);\n' > "$OUTPUT/database.sql"
mkdir -m 700 "$OUTPUT/.media"
printf 'synthetic-media\n' > "$OUTPUT/.media/probe.txt"
tar -czf "$OUTPUT/media.tar.gz" -C "$OUTPUT/.media" .
rm -rf "$OUTPUT/.media"
printf 'format=hau-soc-backup-v1\nproject=%s\ncreated_at=2026-12-04T00:00:00Z\n' "$PROJECT" > "$OUTPUT/backup.properties"
(cd "$OUTPUT" && sha256sum database.sql media.tar.gz backup.properties > SHA256SUMS)
chmod 600 "$OUTPUT"/*
sleep 2
EOF
chmod 0550 /opt/hau-soc/scripts/backup.sh

if ! docker network inspect hau-soc-badging-prod_backup_agent >/dev/null 2>&1; then
  docker network create \
    --driver bridge \
    --internal \
    --subnet 172.31.250.0/24 \
    --gateway 172.31.250.1 \
    --opt com.docker.network.bridge.name=br-hau-backup \
    hau-soc-badging-prod_backup_agent >/dev/null
fi

printf 'header = "Authorization: Bearer %s"\n' "$(cat "$TOKEN_FILE")" > "$AUTH_CONFIG"
printf 'header = "Authorization: Bearer invalid-task04-token"\n' > "$WRONG_AUTH_CONFIG"
chmod 0600 "$AUTH_CONFIG" "$WRONG_AUTH_CONFIG"

wait_ready() {
  attempt=0
  until [ "$(curl -s -o /tmp/agent-health.json -w '%{http_code}' --config "$AUTH_CONFIG" "$BASE/v1/health")" = "200" ]; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 30 ] || { systemctl status hau-soc-backup-agent --no-pager; exit 1; }
    sleep 1
  done
  grep -q '"status":"ready"' /tmp/agent-health.json
}

systemctl start hau-soc-backup-agent
wait_ready
pass "managed service startup and readiness"

docker pull alpine:3.22 >/dev/null
docker run --rm \
  --network hau-soc-badging-prod_backup_agent \
  --volume "$TOKEN_FILE:/run/task04-agent-token:ro" \
  alpine:3.22 \
  sh -c 'token=$(cat /run/task04-agent-token); wget -qO- --header="Authorization: Bearer $token" http://172.31.250.1:3200/v1/health' \
  > /tmp/container-agent-health.json
grep -q '"status":"ready"' /tmp/container-agent-health.json
pass "container-to-host-gateway authenticated connectivity"

systemctl stop hau-soc-backup-agent
if curl -sS --config "$AUTH_CONFIG" "$BASE/v1/health" >/dev/null 2>&1; then
  echo "Agent remained reachable after stop" >&2
  exit 1
fi
systemctl start hau-soc-backup-agent
wait_ready
systemctl restart hau-soc-backup-agent
wait_ready
pass "service stop, start, and restart"

old_pid=$(systemctl show --property MainPID --value hau-soc-backup-agent)
kill -KILL "$old_pid"
attempt=0
until systemctl is-active --quiet hau-soc-backup-agent; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 30 ] || exit 1
  sleep 1
done
sleep 2
new_pid=$(systemctl show --property MainPID --value hau-soc-backup-agent)
[ "$new_pid" != "$old_pid" ]
wait_ready
pass "recovery after process termination"

cp "$TOKEN_FILE" "$TOKEN_FILE.saved"
: > "$TOKEN_FILE"
systemctl stop hau-soc-backup-agent
systemctl reset-failed hau-soc-backup-agent
systemctl start hau-soc-backup-agent || true
attempt=0
until [ "$(systemctl show --property Result --value hau-soc-backup-agent)" = "exit-code" ]; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 20 ] || { echo "Missing secret did not fail safely" >&2; exit 1; }
  sleep 1
done
if curl -s --config "$AUTH_CONFIG" "$BASE/v1/health" >/dev/null 2>&1; then
  echo "Agent became ready with an empty authentication credential" >&2
  exit 1
fi
systemctl stop hau-soc-backup-agent || true
mv "$TOKEN_FILE.saved" "$TOKEN_FILE"
systemctl reset-failed hau-soc-backup-agent
systemctl start hau-soc-backup-agent
wait_ready
pass "missing-secret startup failure and safe recovery"

code=$(curl -sS -o /tmp/invalid-token.json -w '%{http_code}' --config "$WRONG_AUTH_CONFIG" "$BASE/v1/health")
[ "$code" = "401" ]
grep -q '"error":"Unauthorized"' /tmp/invalid-token.json
! grep -q 'task04-synthetic-token' /tmp/invalid-token.json
pass "invalid-token denial"

chown root:root /var/lib/hau-soc-backups
chmod 0700 /var/lib/hau-soc-backups
code=$(curl -sS -o /tmp/storage-health.json -w '%{http_code}' --config "$AUTH_CONFIG" "$BASE/v1/health")
[ "$code" = "503" ]
grep -q 'STORAGE_UNAVAILABLE' /tmp/storage-health.json
chown hau-backup:hau-backup /var/lib/hau-soc-backups
chmod 0700 /var/lib/hau-soc-backups
wait_ready
pass "storage permission failure and safe readiness reporting"

curl -sS --config "$AUTH_CONFIG" -X POST -H 'Content-Type: application/json' -d '{}' \
  "$BASE/v1/backups" > /tmp/task04-backup.json
artifact=$(/usr/bin/node -e 'const fs=require("fs"); const value=JSON.parse(fs.readFileSync("/tmp/task04-backup.json","utf8")); if(!value.artifactName) process.exit(1); process.stdout.write(value.artifactName)')
[ -f "/var/lib/hau-soc-backups/$artifact" ]
[ "$(stat -c '%a' "/var/lib/hau-soc-backups/$artifact")" = "600" ]
before=$(sha256sum "/var/lib/hau-soc-backups/$artifact" | cut -d' ' -f1)
printf '{"artifactName":"%s"}\n' "$artifact" > /tmp/verify-request.json
curl -sS --config "$AUTH_CONFIG" -X POST -H 'Content-Type: application/json' \
  --data-binary @/tmp/verify-request.json "$BASE/v1/verify" | grep -q '"verified":true'
systemctl restart hau-soc-backup-agent
wait_ready
after=$(sha256sum "/var/lib/hau-soc-backups/$artifact" | cut -d' ' -f1)
[ "$before" = "$after" ]
curl -sS --config "$AUTH_CONFIG" "$BASE/v1/backups/$artifact" -o /tmp/downloaded-artifact.enc
[ "$before" = "$(sha256sum /tmp/downloaded-artifact.enc | cut -d' ' -f1)" ]
pass "authenticated encrypted backup, verification, download, and restart preservation"

curl -sS --config "$AUTH_CONFIG" -X POST -H 'Content-Type: application/json' -d '{}' \
  "$BASE/v1/backups" > /tmp/concurrent-first.json &
first_pid=$!
sleep 0.2
code=$(curl -sS --config "$AUTH_CONFIG" -o /tmp/concurrent-second.json -w '%{http_code}' \
  -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/v1/backups")
wait "$first_pid"
[ "$code" = "500" ]
grep -q 'Another backup is already running' /tmp/concurrent-second.json
pass "concurrent operation rejection"

systemctl cat hau-soc-backup-agent
systemctl status hau-soc-backup-agent --no-pager --full
printf 'ALL DISPOSABLE LINUX/SYSTEMD TESTS PASSED\n'
