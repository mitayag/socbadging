#!/bin/sh
set -eu

# Install the compiled host-side agent without creating or replacing secrets.
# Run as root from a trusted production checkout after `npm ci` and `npm run build:backup-agent`.

if [ "$(uname -s)" != "Linux" ]; then
  echo "The managed backup-agent installer requires Linux/systemd." >&2
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "Run this installer as root." >&2
  exit 1
fi

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
[ -x /usr/bin/node ] || { echo "Node.js 22 must be installed at /usr/bin/node." >&2; exit 1; }
[ "$(/usr/bin/node -p 'process.versions.node.split(".")[0]')" = "22" ] || {
  echo "The supported production runtime is Node.js 22 at /usr/bin/node." >&2
  exit 1
}
[ -x /usr/bin/docker ] || { echo "Docker Engine must be installed at /usr/bin/docker." >&2; exit 1; }
/usr/bin/docker compose version >/dev/null 2>&1 || {
  echo "Docker Compose v2 is required." >&2
  exit 1
}
[ -f "$ROOT/dist/backup-agent/backup-agent.js" ] || {
  echo "Run npm run build:backup-agent before installation." >&2
  exit 1
}
/usr/bin/node --check "$ROOT/dist/backup-agent/backup-agent.js"
getent group docker >/dev/null || { echo "The docker group is required." >&2; exit 1; }

if ! getent group hau-backup >/dev/null; then
  groupadd --system hau-backup
fi
if ! id hau-backup >/dev/null 2>&1; then
  useradd --system --gid hau-backup --home-dir /nonexistent --shell /usr/sbin/nologin hau-backup
fi
# Docker membership is host-root-equivalent and is required only by this isolated agent.
usermod -a -G docker hau-backup

install -d -m 0750 -o root -g hau-backup /opt/hau-soc /opt/hau-soc/agent /opt/hau-soc/scripts
install -m 0644 "$ROOT"/dist/backup-agent/*.js /opt/hau-soc/agent/
printf '{"type":"module"}\n' > /opt/hau-soc/agent/package.json
chmod 0644 /opt/hau-soc/agent/package.json
install -m 0550 -o root -g hau-backup \
  "$ROOT/scripts/backup.sh" \
  "$ROOT/scripts/restore.sh" \
  "$ROOT/scripts/verify-backup.sh" \
  "$ROOT/scripts/backup-signing-key.sh" \
  /opt/hau-soc/scripts/
if [ -f "$ROOT/docs/operations/backup-agent-production.md" ]; then
  install -m 0640 -o root -g hau-backup \
    "$ROOT/docs/operations/backup-agent-production.md" /opt/hau-soc/README.backup-agent.md
fi
if [ -f "$ROOT/docs/operations/legacy-backup-recovery.md" ]; then
  install -m 0640 -o root -g hau-backup \
    "$ROOT/docs/operations/legacy-backup-recovery.md" /opt/hau-soc/README.legacy-backup-recovery.md
fi

install -d -m 0700 -o hau-backup -g hau-backup /var/lib/hau-soc-backups
install -d -m 0750 -o root -g hau-backup /etc/hau-soc
install -d -m 0700 -o root -g root /etc/hau-soc/secrets
if [ ! -e /etc/hau-soc/backup-agent.env ]; then
  install -m 0640 -o root -g hau-backup \
    "$ROOT/deploy/backup-agent.env.example" /etc/hau-soc/backup-agent.env
fi
install -m 0644 "$ROOT/deploy/hau-soc-backup-agent.service" \
  /etc/systemd/system/hau-soc-backup-agent.service

systemd-analyze verify /etc/systemd/system/hau-soc-backup-agent.service
systemctl daemon-reload
systemctl enable hau-soc-backup-agent.service

printf '%s\n' \
  "Compiled agent installed. Secrets were not created or changed." \
  "Provision /etc/hau-soc/secrets/backup_agent_token and backup_passphrase with mode 0600," \
  "create the restricted Compose backup_agent network, then start hau-soc-backup-agent."
