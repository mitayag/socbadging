#!/bin/sh
set -eu

# Disposable Docker-only operational test. Uses synthetic data and deletes every
# Compose project, container, secret, and encrypted archive before exiting.

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
WORK=$(mktemp -d)
SOURCE_PROJECT=hau_task04_backup
DRILL_PROJECT=hau_task04_drill
MISSING_PROJECT=hau_task04_missing
MAILPIT_CONTAINER=hau-task04-mailpit
AGENT_PIDS=""

cleanup() {
  for pid in $AGENT_PIDS; do kill "$pid" >/dev/null 2>&1 || true; done
  docker stop "$MAILPIT_CONTAINER" >/dev/null 2>&1 || true
  docker compose -p "$SOURCE_PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true
  docker compose -p "$DRILL_PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT INT TERM

cd "$ROOT"
npm run build:backup-agent

TOKEN=task04-synthetic-token-with-at-least-32-characters
PASSPHRASE=task04-synthetic-encryption-passphrase-not-for-production
printf '%s\n' "$PASSPHRASE" > "$WORK/passphrase"
printf '%s\n' 'not-an-authenticated-encrypted-archive' > "$WORK/corrupt-task04.enc"
chmod 0600 "$WORK/passphrase" "$WORK/corrupt-task04.enc"
mkdir -m 0700 "$WORK/artifacts"

export MARIADB_DATABASE=badging
export MARIADB_USER=badging
export MARIADB_PASSWORD=task04-disposable-db
export MARIADB_ROOT_PASSWORD=task04-disposable-root
export DATABASE_URL=mysql://badging:task04-disposable-db@db:3306/badging
export APP_URL=http://127.0.0.1:3000
export SIGNING_PRIVATE_KEY_FILE="$WORK/unused-signing-key"
printf '%s\n' '{"privateKeyMultibase":"not-used"}' > "$SIGNING_PRIVATE_KEY_FILE"
chmod 0600 "$SIGNING_PRIVATE_KEY_FILE"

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

start_project "$SOURCE_PROJECT" 3323
start_project "$DRILL_PROJECT" 3324

docker compose -p "$SOURCE_PROJECT" exec -T db sh -lc \
  'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE" -e "CREATE TABLE backup_probe (id INT PRIMARY KEY, public_id VARCHAR(64)); INSERT INTO backup_probe VALUES (1, '\''task04-synthetic-public-id'\'');"'
docker run --rm -v "${SOURCE_PROJECT}_media_data:/media" alpine:3.22 sh -lc \
  'mkdir -p /media/badges && printf "task04-synthetic-media" > /media/badges/probe.txt'

start_agent() {
  port="$1"
  backup_project="$2"
  minimum="$3"
  BACKUP_ROOT="$WORK/artifacts" \
  BACKUP_PROJECT="$backup_project" \
  BACKUP_DRILL_PROJECT="$DRILL_PROJECT" \
  BACKUP_PASSPHRASE_FILE="$WORK/passphrase" \
  BACKUP_AGENT_TOKEN="$TOKEN" \
  BACKUP_AGENT_HOST=127.0.0.1 \
  BACKUP_AGENT_PORT="$port" \
  BACKUP_MIN_FREE_BYTES="$minimum" \
  BACKUP_OFFSITE_DIR= \
  node "$ROOT/dist/backup-agent/backup-agent.js" > "$WORK/agent-$port.log" 2>&1 &
  AGENT_PIDS="$AGENT_PIDS $!"
}

start_agent 3210 "$SOURCE_PROJECT" 1
start_agent 3211 "$MISSING_PROJECT" 1
start_agent 3212 "$SOURCE_PROJECT" 9007199254740991

docker run --rm -d --name "$MAILPIT_CONTAINER" \
  -p 127.0.0.1:1026:1025 -p 127.0.0.1:8026:8025 axllent/mailpit:v1.27 >/dev/null

printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" > "$WORK/auth.conf"
chmod 0600 "$WORK/auth.conf"
attempt=0
until [ "$(curl -s -o "$WORK/health.json" -w '%{http_code}' --config "$WORK/auth.conf" http://127.0.0.1:3210/v1/health)" = "200" ]; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 60 ] || { cat "$WORK/agent-3210.log"; exit 1; }
  sleep 1
done

export TEST_DATABASE_URL=mysql://root:root@127.0.0.1:3311/badging_stage8_test
export BACKUP_OPERATIONAL_TEST=true
export BACKUP_AGENT_URL=http://127.0.0.1:3210
export BACKUP_FAILURE_AGENT_URL=http://127.0.0.1:3211
export BACKUP_STORAGE_AGENT_URL=http://127.0.0.1:3212
export BACKUP_AGENT_TOKEN="$TOKEN"
export BACKUP_AGENT_OPERATION_TIMEOUT_MS=900000
export BACKUP_AGENT_HEALTH_TIMEOUT_MS=5000
export MAILPIT_SMTP_HOST=127.0.0.1
export MAILPIT_SMTP_PORT=1026
export MAILPIT_API_URL=http://127.0.0.1:8026

npm run test:integration -- src/modules/backup/services/backup-agent-operational.integration.test.ts
printf 'BACKUP AGENT OPERATIONAL TESTS PASSED\n'
