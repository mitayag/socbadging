#!/bin/bash
# Stage 6F worker-only recovery. Requires explicit approval.
# Run as an authorized administrator on badging-server.
set -euo pipefail

if [ "${STAGE6F_APPROVED:-}" != "YES" ]; then
  echo "Refusing to run: set STAGE6F_APPROVED=YES only after written approval." >&2
  exit 1
fi
if [ "${STAGE6F_PREREQUISITES_ACK:-}" != "YES" ]; then
  echo "Refusing to run: set STAGE6F_PREREQUISITES_ACK=YES only after reviewing current backup and signing-key recovery prerequisites." >&2
  exit 1
fi

PROD_PROJECT=hau_soc_badging_stage2
COMPOSE_FILE=/opt/socbadging/compose.production.yaml
ENV_FILE=/etc/hau-soc/production.env
WORKER=hau_soc_badging_stage2-worker-1
WEB=hau_soc_badging_stage2-web-1
BREVO=/var/tmp/socbadging-stage6d/production-brevo.override.yaml
IMAGES=/var/tmp/socbadging-stage6d/production-stage6b-images.override.yaml

for f in "$COMPOSE_FILE" "$ENV_FILE" "$BREVO" "$IMAGES"; do
  [ -f "$f" ] || { echo "Missing required file: $f" >&2; exit 1; }
done

sudo test -s /etc/hau-soc/secrets/brevo_smtp_password \
  || { echo "Brevo SMTP password secret is empty/missing; install the approved key first." >&2; exit 1; }
SECRET_MODE=$(sudo stat -c '%a' /etc/hau-soc/secrets/brevo_smtp_password)
[ "$SECRET_MODE" = "600" ] \
  || { echo "Brevo SMTP password secret mode is $SECRET_MODE; expected 600" >&2; exit 1; }
echo "secret=nonempty mode=600"

printf '%s\n' "8e314a5fda4ab1f00e02c2520a6fd2ea03d9b265062d3d8108f05308e8e3aa2c  $BREVO" \
  "12d7ca12900e9c82884806b2b74429d447a7b68dbd61c82d1062588659f66337  $IMAGES" \
  | sha256sum -c - >/dev/null || { echo "Override checksum mismatch" >&2; exit 1; }

WEB_IMAGE_ID=$(docker image inspect hau-soc-badging-web:stage6b-6d2f403-a8c209e18d5f --format '{{.Id}}')
WORKER_IMAGE_ID=$(docker image inspect hau-soc-badging-worker:stage6b-6d2f403-a8c209e18d5f --format '{{.Id}}')
WEB_ROLLBACK_ID=$(docker image inspect socbadging-web:rollback-20261123 --format '{{.Id}}')
WORKER_ROLLBACK_ID=$(docker image inspect socbadging-worker:rollback-20261123 --format '{{.Id}}')
[ "$WEB_IMAGE_ID" = "sha256:927561474586020d4753446bd52328c9af9f597e22ae3c1874bb1589a7204d38" ] \
  || { echo "Web release image ID mismatch: $WEB_IMAGE_ID" >&2; exit 1; }
[ "$WORKER_IMAGE_ID" = "sha256:511a1a2f8afea034992f4266a423f049ec04e8fa98a28c96dbe05116b7d38379" ] \
  || { echo "Worker release image ID mismatch: $WORKER_IMAGE_ID" >&2; exit 1; }
[ "$WEB_ROLLBACK_ID" = "sha256:f80a9d4bdb87779c650c81b8493d0e6723f26294072e9eccd1e45bbcbd089205" ] \
  || { echo "Web rollback image ID mismatch" >&2; exit 1; }
[ "$WORKER_ROLLBACK_ID" = "sha256:dc083f41d21a991d2a661a34104a9827357afe31287a971c187e02dc2f21e914" ] \
  || { echo "Worker rollback image ID mismatch" >&2; exit 1; }

COMPOSE_ARGS=(-f "$COMPOSE_FILE")
for f in /opt/socbadging/deploy/staging.override.yaml /opt/socbadging/deploy/staging-healthfix.override.yaml; do
  [ -f "$f" ] && COMPOSE_ARGS+=(-f "$f")
done
COMPOSE_ARGS+=(-f "$BREVO" -f "$IMAGES")

docker compose -p "$PROD_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" config --quiet
docker compose -p "$PROD_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" config --format json \
  | jq -e '
    .services.worker.environment.EMAIL_DELIVERY_MODE == "brevo" and
    .services.worker.environment.EMAIL_RECIPIENT_POLICY == "staging" and
    .services.worker.environment.EXTERNAL_EMAIL_ALLOWLIST == "authorized-test-recipient@example.org" and
    .services.worker.environment.BREVO_SMTP_USER == "<redacted-brevo-smtp-username>" and
    .services.worker.environment.BREVO_SMTP_PORT == "587" and
    .services.web.environment.EMAIL_DELIVERY_MODE == "brevo" and
    .services.web.environment.EMAIL_RECIPIENT_POLICY == "staging" and
    .services.web.environment.EXTERNAL_EMAIL_ALLOWLIST == "authorized-test-recipient@example.org" and
    .services.web.environment.BREVO_SMTP_USER == "<redacted-brevo-smtp-username>" and
    ([.services.worker.secrets[].source] | index("brevo_smtp_password") != null) and
    ([.services.web.secrets[].source] | index("brevo_smtp_password") != null) and
    ([.services.web.secrets[].source] | index("brevo_webhook_secret") != null)
  ' >/dev/null || { echo "Rendered override validation failed" >&2; exit 1; }

HEALTH_URL=https://socbadging.hausoc.org/api/health
curl -fsS --max-time 10 "$HEALTH_URL" >/dev/null || { echo "Web health failed at $HEALTH_URL" >&2; exit 1; }

PENDING=$(docker compose -p "$PROD_PROJECT" -f "$COMPOSE_FILE" exec -T db sh -lc '
  mariadb -N -B -uroot -p"$(cat /run/secrets/db_root_password)" "$MARIADB_DATABASE" -e "
    SELECT COUNT(*) FROM notification_deliveries
      WHERE status IN ('\''PENDING'\'','\''RETRY_SCHEDULED'\'','\''PROCESSING'\'');
  "
')
STARTED=$(docker compose -p "$PROD_PROJECT" -f "$COMPOSE_FILE" exec -T db sh -lc '
  mariadb -N -B -uroot -p"$(cat /run/secrets/db_root_password)" "$MARIADB_DATABASE" -e "
    SELECT COUNT(*) FROM notification_delivery_attempts WHERE outcome = '\''STARTED'\'';
  "
')
DUPES=$(docker compose -p "$PROD_PROJECT" -f "$COMPOSE_FILE" exec -T db sh -lc '
  mariadb -N -B -uroot -p"$(cat /run/secrets/db_root_password)" "$MARIADB_DATABASE" -e "
    SELECT COUNT(*) FROM (
      SELECT provider_message_id FROM notification_deliveries
      WHERE provider_message_id IS NOT NULL
      GROUP BY provider_message_id HAVING COUNT(*) > 1
    ) d;
  "
')
echo "queue_safety=pending_retry_processing:$PENDING started:$STARTED duplicate_provider_ids:$DUPES"
[ "$PENDING" = 0 ] && [ "$STARTED" = 0 ] && [ "$DUPES" = 0 ] \
  || { echo "Queue safety check failed: pending=$PENDING started=$STARTED duplicateProviderIds=$DUPES" >&2; exit 1; }
echo "queue_safety=PASS"

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
RECORD=/var/tmp/socbadging-stage6f-$STAMP
sudo install -d -m 700 "$RECORD"
docker inspect "$WORKER" | sudo tee "$RECORD/worker-before.json" >/dev/null
docker inspect "$WEB" | sudo tee "$RECORD/web-before.json" >/dev/null

docker compose -p "$PROD_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_ARGS[@]}" \
  up -d --no-deps --no-build worker

WORKER_STATE=""
for i in $(seq 1 9); do
  WORKER_STATE=$(docker inspect "$WORKER" --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}')
  [ "$WORKER_STATE" = "running healthy" ] && break
  sleep 10
done
echo "worker_state=$WORKER_STATE"
[ "$WORKER_STATE" = "running healthy" ] \
  || { echo "Worker did not become running/healthy; inspect logs and consider rollback." >&2; docker logs --since=5m --tail=80 "$WORKER" >&2 || true; exit 1; }
docker logs --since=5m --tail=80 "$WORKER"
curl -fsS --max-time 10 "$HEALTH_URL"
echo
echo "Worker-only recovery started. Review health/logs. No email should be sent with an empty queue."
echo "Rollback: recreate worker with socbadging-worker:rollback-20261123; do not restore DB or keys."
