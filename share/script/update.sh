#!/usr/bin/env bash
# Update der Share-App. Auf dem LXC liegt das Share-Paket standalone
# (Inhalt von share/), z.B. /opt/apps/rosti-share — kein Monorepo-Checkout.
#
# Auf dem LXC:
#   ./script/update.sh --local --skip-git
#
# Vom Arbeitsrechner / CI (rsync + SSH über WireGuard):
#   SHARE_HOST=root@10.0.0.5 SHARE_DIR=/opt/apps/rosti-share \
#     ./share/script/update.sh --remote

set -euo pipefail

SHARE_HOST="${SHARE_HOST:-root@10.0.0.5}"
SHARE_DIR="${SHARE_DIR:-/opt/apps/rosti-share}"
BRANCH="${SHARE_BRANCH:-main}"
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-2}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Paketwurzel mit docker-compose.yml (lokal: …/share)
SHARE_PKG_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

SKIP_GIT=0

log()  { printf '==> %s\n' "$*"; }
ok()   { printf '    ✓ %s\n' "$*"; }
warn() { printf '    ! %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: update.sh [--remote] [--local] [--skip-git] [--help]

  --local      Docker-Rebuild im Share-Paket (Standard)
  --remote     rsync Paket → LXC, dann remote --local --skip-git
  --skip-git   Kein git pull (Standard bei --remote nach rsync)
  --help       Diese Hilfe

Umgebung:
  SHARE_HOST       SSH-Ziel (Default: root@10.0.0.5)
  SHARE_DIR        Share-Paket auf dem Host (Default: /opt/apps/rosti-share)
  SHARE_BRANCH     Git-Branch falls lokal mit .git (Default: main)
  HEALTH_RETRIES   Health-Check Versuche (Default: 30)
  HEALTH_INTERVAL  Sekunden zwischen Versuchen (Default: 2)

Hinweis: .env auf dem Server wird bei rsync nicht überschrieben.
EOF
}

compose() {
  docker compose "$@"
}

load_env_port() {
  local port=3080 line
  if [[ -f .env ]]; then
    line="$(grep -E '^[[:space:]]*SHARE_PORT=' .env | tail -n1 || true)"
    if [[ -n "${line}" ]]; then
      port="${line#*=}"
      port="${port%%#*}"
      port="$(printf '%s' "${port}" | tr -d '[:space:]"'"'")"
    fi
  fi
  [[ "${port}" =~ ^[0-9]+$ ]] || port=3080
  printf '%s' "${port}"
}

wait_healthy() {
  local port="$1"
  local url="http://127.0.0.1:${port}/api/health"
  local i body

  log "Health-Check: ${url}"
  for ((i = 1; i <= HEALTH_RETRIES; i++)); do
    if body="$(curl -fsS --connect-timeout 2 --max-time 5 "${url}" 2>/dev/null)"; then
      ok "HTTP OK (${i}/${HEALTH_RETRIES}): ${body}"
      if printf '%s' "${body}" | grep -Eq '"server"[[:space:]]*:[[:space:]]*true'; then
        return 0
      fi
      warn "Antwort ohne server=true — warte weiter…"
    else
      printf '    … warte auf App (%s/%s)\n' "${i}" "${HEALTH_RETRIES}"
    fi
    sleep "${HEALTH_INTERVAL}"
  done
  die "Health-Check fehlgeschlagen nach $((HEALTH_RETRIES * HEALTH_INTERVAL))s"
}

update_local() {
  cd "${SHARE_PKG_DIR}"

  command -v docker >/dev/null || die "docker fehlt"
  command -v curl >/dev/null || die "curl fehlt"
  docker compose version >/dev/null 2>&1 || die "docker compose fehlt"
  [[ -f docker-compose.yml ]] || die "docker-compose.yml nicht in ${SHARE_PKG_DIR}"
  [[ -f .env ]] || die ".env fehlt in ${SHARE_PKG_DIR}"

  log "Share-Paket: ${SHARE_PKG_DIR}"

  if [[ "${SKIP_GIT}" -eq 0 ]]; then
    if [[ -d .git ]]; then
      command -v git >/dev/null || die "git fehlt"
      log "Git: fetch + fast-forward"
      git fetch --prune origin
      git checkout "${BRANCH}"
      git pull --ff-only origin "${BRANCH}"
      ok "$(git rev-parse --short HEAD) — $(git log -1 --pretty=format:'%s')"
    else
      warn "Kein .git im Paket — Git-Schritt übersprungen (standalone Deploy)"
    fi
  else
    log "Git: übersprungen (--skip-git)"
  fi

  log "Docker: Images pullen + Stack neu bauen/starten"
  compose pull
  compose up -d --build --remove-orphans
  ok "Container laufen"
  compose ps

  log "Docker: ungenutzte Images/Build-Cache bereinigen"
  docker image prune -f
  docker builder prune -f >/dev/null
  ok "Bereinigung fertig"

  local port
  port="$(load_env_port)"
  wait_healthy "${port}"

  log "Fertig."
}

update_remote() {
  command -v ssh >/dev/null || die "ssh fehlt"
  command -v rsync >/dev/null || die "rsync fehlt"

  log "Remote-Update: ${SHARE_HOST}:${SHARE_DIR}"
  log "rsync ${SHARE_PKG_DIR}/ → ${SHARE_HOST}:${SHARE_DIR}/ (ohne .env)"

  # shellcheck disable=SC2029
  ssh -o BatchMode=yes -o ConnectTimeout=15 "${SHARE_HOST}" bash -s <<EOF
set -euo pipefail
mkdir -p $(printf '%q' "${SHARE_DIR}")
if ! command -v rsync >/dev/null 2>&1; then
  echo "==> rsync fehlt — installiere…"
  if command -v apt-get >/dev/null 2>&1; then
    apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq rsync
  else
    echo "ERROR: rsync nicht installiert und kein apt-get" >&2
    exit 1
  fi
fi
EOF

  rsync -az --delete \
    -e "ssh -o BatchMode=yes -o ConnectTimeout=15" \
    --exclude '.env' \
    --exclude 'node_modules/' \
    --exclude 'dist/' \
    --exclude 'data/' \
    --exclude '.git/' \
    --exclude '*.db' \
    --exclude '*.db-*' \
    "${SHARE_PKG_DIR}/" "${SHARE_HOST}:${SHARE_DIR}/"
  ok "rsync fertig"

  # shellcheck disable=SC2029
  ssh -o BatchMode=yes -o ConnectTimeout=15 "${SHARE_HOST}" bash -s <<EOF
set -euo pipefail
cd $(printf '%q' "${SHARE_DIR}")
export HEALTH_RETRIES=$(printf '%q' "${HEALTH_RETRIES}")
export HEALTH_INTERVAL=$(printf '%q' "${HEALTH_INTERVAL}")
chmod +x script/update.sh
exec bash script/update.sh --local --skip-git
EOF
}

MODE="local"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --remote)   MODE="remote"; shift ;;
    --local)    MODE="local"; shift ;;
    --skip-git) SKIP_GIT=1; shift ;;
    -h|--help)  usage; exit 0 ;;
    *)          die "Unbekannte Option: $1 (siehe --help)" ;;
  esac
done

case "${MODE}" in
  remote) update_remote ;;
  local)  update_local ;;
esac
