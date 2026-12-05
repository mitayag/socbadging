#!/bin/bash
# Install the approved Brevo SMTP key into the protected production secret file.
# Requires explicit approval. Never prints the secret.
set -euo pipefail

if [ "${STAGE6F_SECRET_APPROVED:-}" != "YES" ]; then
  echo "Refusing to run: set STAGE6F_SECRET_APPROVED=YES only after written approval." >&2
  exit 1
fi

SECRET_DIR=/etc/hau-soc/secrets
SECRET_PATH="$SECRET_DIR/brevo_smtp_password"
[ -d "$SECRET_DIR" ] || { echo "Secret directory missing: $SECRET_DIR" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "Run as root via the approved administrative session." >&2; exit 1; }
if [ -s "$SECRET_PATH" ] && [ "${STAGE6F_REPLACE_SECRET:-}" != "YES" ]; then
  echo "Refusing to overwrite a nonempty secret without STAGE6F_REPLACE_SECRET=YES." >&2
  exit 1
fi

printf 'Paste the approved Brevo SMTP key (input hidden): ' >&2
IFS= read -r -s secret
printf '\n' >&2
secret="${secret%$'\r'}"
if [ -z "$secret" ]; then
  echo "Empty input; secret not changed." >&2
  exit 1
fi
if [ "${#secret}" -gt 4096 ]; then
  echo "Input too long; secret not changed." >&2
  exit 1
fi

umask 077
TMP="$(mktemp "$SECRET_DIR/.brevo_smtp_password.XXXXXX")"
cleanup() { rm -f "$TMP"; }
trap cleanup EXIT INT TERM
printf '%s' "$secret" > "$TMP"
chown root:root "$TMP"
chmod 600 "$TMP"
mv -f "$TMP" "$SECRET_PATH"
unset secret
trap - EXIT INT TERM

[ -s "$SECRET_PATH" ] || { echo "Installed secret is empty; aborting." >&2; exit 1; }
echo "brevo_smtp_password=installed-nonempty"
echo "size_bytes=$(stat -c '%s' "$SECRET_PATH")"
echo "mode=$(stat -c '%a' "$SECRET_PATH") owner=$(stat -c '%U:%G' "$SECRET_PATH")"
echo "No service was restarted and no email was sent."
