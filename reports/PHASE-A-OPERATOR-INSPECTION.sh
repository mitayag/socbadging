#!/bin/sh
# Read-only SOC Badging production inspection.
# Run only as an authorized production administrator on badging-server.
# This script does not start, stop, restart, rebuild, or modify services.
set -eu

PROD_PROJECT=hau_soc_badging_stage2
COMPOSE_FILE=/opt/socbadging/compose.production.yaml
ENV_FILE=/etc/hau-soc/production.env
WEB=hau_soc_badging_stage2-web-1
WORKER=hau_soc_badging_stage2-worker-1

echo "== UTC =="
date -u

echo "== Host =="
uname -a
df -h / /var/lib/docker /var/tmp 2>/dev/null || true

echo "== Compose services =="
docker compose -p "$PROD_PROJECT" --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps

echo "== Images =="
docker image inspect "$WEB" --format 'web image={{.Image}} created={{.Created}}' 2>/dev/null || true
docker image inspect "$WORKER" --format 'worker image={{.Image}} created={{.Created}}' 2>/dev/null || true
docker image inspect socbadging-web:rollback-20261123 --format 'web rollback={{.Id}}' 2>/dev/null || true
docker image inspect socbadging-worker:rollback-20261123 --format 'worker rollback={{.Id}}' 2>/dev/null || true
for tag in   hau-soc-badging-web:stage6b-6d2f403-a8c209e18d5f   hau-soc-badging-worker:stage6b-6d2f403-a8c209e18d5f; do
  if docker image inspect "$tag" >/dev/null 2>&1; then
    echo "$tag=present"
  else
    echo "$tag=MISSING"
  fi
done

echo "== Web state =="
docker inspect "$WEB" --format 'status={{.State.Status}} health={{if .State.Health}}{{.State.Health.Status}}{{end}} restart={{.RestartCount}} user={{.Config.User}} entrypoint={{json .Config.Entrypoint}}' 2>/dev/null || true
docker inspect "$WEB" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null \
  | cut -d= -f1 | sort | grep -E '^(DATABASE_URL|SIGNER_TOKEN|SIGNER_URL|SIGNING_KEY_ID|SIGNING_CRYPTOSUITE|APP_URL|ISSUER_URL|EMAIL_DELIVERY_MODE|EMAIL_RECIPIENT_POLICY|EXTERNAL_EMAIL_ENABLED|BREVO_SMTP_USER|BREVO_SENDER)$' || true
docker inspect "$WEB" --format 'secrets={{json .Config.Secrets}}' 2>/dev/null || true

echo "== Worker state =="
docker inspect "$WORKER" --format 'status={{.State.Status}} exit={{.State.ExitCode}} health={{if .State.Health}}{{.State.Health.Status}}{{end}} restart={{.RestartCount}} user={{.Config.User}} entrypoint={{json .Config.Entrypoint}}' 2>/dev/null || true
docker inspect "$WORKER" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null \
  | cut -d= -f1 | sort | grep -E '^(DATABASE_URL|EMAIL_DELIVERY_MODE|EMAIL_RECIPIENT_POLICY|EXTERNAL_EMAIL_ENABLED|EXTERNAL_EMAIL_ALLOWLIST|BREVO_SMTP_HOST|BREVO_SMTP_PORT|BREVO_SMTP_USER|BREVO_SENDER|NOTIFICATION_CYCLE_TIMEOUT_MS)$' || true
docker inspect "$WORKER" --format 'secrets={{json .Config.Secrets}}' 2>/dev/null || true
docker logs --tail=120 "$WORKER" 2>&1 || true

echo "== Brevo configuration presence =="
if docker inspect "$WEB" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -Fqx 'BREVO_SMTP_USER=<redacted-brevo-smtp-username>'; then
  echo "web BREVO_SMTP_USER=confirmed"
else
  echo "web BREVO_SMTP_USER=MISMATCH_OR_MISSING"
fi
if docker inspect "$WORKER" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -Fqx 'BREVO_SMTP_USER=<redacted-brevo-smtp-username>'; then
  echo "worker BREVO_SMTP_USER=confirmed"
else
  echo "worker BREVO_SMTP_USER=MISMATCH_OR_MISSING"
fi
if sudo test -s /etc/hau-soc/secrets/brevo_smtp_password; then
  echo "brevo_smtp_password=nonempty"
else
  echo "brevo_smtp_password=EMPTY_OR_MISSING"
fi
if sudo test -f /etc/hau-soc/secrets/brevo_smtp_password; then
  echo "brevo_smtp_password_size_bytes=$(sudo stat -c '%s' /etc/hau-soc/secrets/brevo_smtp_password)"
fi

echo "== Health =="
for url in https://socbadging.hausoc.org/api/health http://192.168.3.234:3002/api/health; do
  code=$(curl -sS -o /tmp/hau-soc-health.$$ -w '%{http_code}' --max-time 10 "$url" 2>/dev/null || echo 000)
  echo "$url HTTP=$code"
  cat /tmp/hau-soc-health.$$ 2>/dev/null || true
  rm -f /tmp/hau-soc-health.$$
  echo
done

echo "== Queue and migration state =="
docker compose -p "$PROD_PROJECT" -f "$COMPOSE_FILE" exec -T db sh -lc '
  mariadb -N -B -uroot -p"$(cat /run/secrets/db_root_password)" "$MARIADB_DATABASE" -e "
    SELECT delivery_channel, status, COUNT(*) FROM notification_deliveries GROUP BY delivery_channel, status;
    SELECT COUNT(*) AS unfinished_started FROM notification_delivery_attempts WHERE outcome = '\''STARTED'\'';
    SELECT provider_message_id, COUNT(*) FROM notification_deliveries
      WHERE provider_message_id IS NOT NULL
      GROUP BY provider_message_id HAVING COUNT(*) > 1;
    SELECT COUNT(*) AS pending_migrations FROM _prisma_migrations
      WHERE finished_at IS NULL AND rolled_back_at IS NULL;
    SELECT id, mail_status, recorded_at, TIMESTAMPDIFF(SECOND, recorded_at, UTC_TIMESTAMP()) AS age_seconds
      FROM operational_heartbeats WHERE id = '\''notification-worker'\'';
  "
' || true

echo "== Secret metadata =="
sudo ls -l /etc/hau-soc/secrets 2>/dev/null || true
for f in database_url signer_token brevo_smtp_password brevo_webhook_secret; do
  if sudo test -e "/etc/hau-soc/secrets/$f"; then
    echo "$f=present"
  else
    echo "$f=MISSING"
  fi
done

echo "== Backups =="
sudo find /var/backups/hau-soc -maxdepth 4 -type f 2>/dev/null | sort | tail -80 || true
BACKUP_SUMS=$(sudo find /var/backups/hau-soc -maxdepth 4 -type f -name SHA256SUMS 2>/dev/null | sort | tail -1)
if [ -n "$BACKUP_SUMS" ]; then
  LATEST_BACKUP=$(dirname "$BACKUP_SUMS")
  echo "latest_backup=$LATEST_BACKUP"
  if [ -x /opt/socbadging/scripts/verify-backup.sh ]; then
    sudo sh /opt/socbadging/scripts/verify-backup.sh --input "$LATEST_BACKUP" 2>&1 || echo "backup_verify=FAILED"
  else
    sudo sh -c "cd '$LATEST_BACKUP' && sha256sum -c SHA256SUMS" 2>/dev/null || echo "backup_checksum_check=FAILED_OR_MISSING"
    sudo sh -c "cd '$LATEST_BACKUP' && tar -tzf media.tar.gz >/dev/null" 2>/dev/null && echo "media_archive=OK" || echo "media_archive=FAILED_OR_MISSING"
  fi
else
  LATEST_BACKUP=$(sudo find /var/backups/hau-soc -maxdepth 4 -type f -name database.sql 2>/dev/null | sort | tail -1)
  if [ -n "$LATEST_BACKUP" ]; then
    LATEST_BACKUP=$(dirname "$LATEST_BACKUP")
    echo "latest_backup=$LATEST_BACKUP (no SHA256SUMS found)"
  else
    echo "latest_backup=NONE_FOUND"
  fi
fi
SIGNING_BACKUP=$(sudo find /var/backups/hau-soc -maxdepth 4 -type f \( -name 'signing-key.tar.gz.enc' -o -name 'signing-key-*.enc' \) 2>/dev/null | sort | tail -1)
if [ -n "$SIGNING_BACKUP" ]; then
  echo "latest_signing_key_backup=$SIGNING_BACKUP"
else
  echo "latest_signing_key_backup=NONE_FOUND"
fi

echo "== Signing key metadata =="
sudo ls -l /etc/hau-soc/secrets/signing_key 2>/dev/null || true
sudo stat -c '%U %G %a %s %n' /etc/hau-soc/secrets/signing_key 2>/dev/null || true

echo "== Restricted SSH policy =="
sudo sshd -T -C user=socbadging-test,host=localhost,addr=127.0.0.1 2>/dev/null \
  | grep -E '^(passwordauthentication|pubkeyauthentication|authenticationmethods|permitrootlogin|allowtcpforwarding|allowagentforwarding|x11forwarding|permittty|permitopen|permittunnel|forcecommand|chrootdirectory)$' || true

echo "== End read-only inspection =="
