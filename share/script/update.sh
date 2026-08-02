#!/usr/bin/env bash
# Vollständiges Update der Share-App auf dem LXC (git pull, rebuild, restart,
# Docker-Bereinigung, Health-Check).
#
# Auf dem LXC (Repo-Root oder share/):
#   ./share/script/update.sh
#   # bzw. aus share/:
#   ./script/update.sh
#
# Vom Arbeitsrechner / CI (über WireGuard/SSH ins interne Netz):
#   SHARE_HOST=root@10.0.0.13 SHARE_DIR=/opt/apps/rezepti-share \
#     ./share/script/update.sh --remote

set -euo pipefail

SHARE_HOST="${SHARE_HOST:-root@10.0.0.13}"
SHARE_DIR="${SHARE_DIR:-/opt/apps/rezepti-share}"
BRANCH="${SHARE_BRANCH:-main}"
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-2}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# share/ (Paketwurzel mit docker-compose.yml)
SHARE_PKG_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
# Monorepo-Root (Parent von share/)
REPO_DIR="$(cd "${SHARE_PKG_DIR}/.." && pwd)"

SKIP_GIT=0

log()  { printf '==> %s\n' "$*"; }
ok()   { printf '    ✓ %s\n' "$*"; }
warn() { printf '    ! %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: update.sh [--remote] [--local] [--skip-git] [--help]

  --local      Update im Share-Paket ausführen (Standard)
  --remote     Per SSH auf dem Share-LXC aktualisieren (SHARE_HOST / SHARE_DIR)
  --skip-git   Kein git pull (nur rebuild/restart/cleanup/health)
  --help       Diese Hilfe

Umgebung:
  SHARE_HOST       SSH-Ziel (Default: root@share)
  SHARE_DIR        Repo-Root auf dem Host (Default: /opt/apps/rezepti-share)
  SHARE_BRANCH     Git-Branch (Default: main)
  HEALTH_RETRIES   Health-Check Versuche (Default: 30)
  HEALTH_INTERVAL  Sekunden zwischen Versuchen (Default: 2)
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

  command -v git >/dev/null || die "git fehlt"
  command -v docker >/dev/null || die "docker fehlt"
  command -v curl >/dev/null || die "curl fehlt"
  docker compose version >/dev/null 2>&1 || die "docker compose fehlt"
  [[ -f docker-compose.yml ]] || die "docker-compose.yml nicht in ${SHARE_PKG_DIR}"
  [[ -f .env ]] || die ".env fehlt in ${SHARE_PKG_DIR}"

  log "Share-Paket: ${SHARE_PKG_DIR}"
  log "Repo: ${REPO_DIR}"
  log "Branch: ${BRANCH}"

  if [[ "${SKIP_GIT}" -eq 0 ]]; then
    log "Git: fetch + fast-forward (Repo-Root)"
    (
      cd "${REPO_DIR}"
      git fetch --prune origin
      git checkout "${BRANCH}"
      git pull --ff-only origin "${BRANCH}"
    )
  else
    log "Git: übersprungen (--skip-git)"
  fi
  ok "$(cd "${REPO_DIR}" && git rev-parse --short HEAD) — $(cd "${REPO_DIR}" && git log -1 --pretty=format:'%s')"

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
  log "Remote-Update: ${SHARE_HOST}:${SHARE_DIR} (${BRANCH})"
  # shellcheck disable=SC2029
  ssh -o BatchMode=yes -o ConnectTimeout=15 "${SHARE_HOST}" bash -s <<EOF
set -euo pipefail
cd $(printf '%q' "${SHARE_DIR}")
git fetch --prune origin
git checkout $(printf '%q' "${BRANCH}")
git pull --ff-only origin $(printf '%q' "${BRANCH}")
export SHARE_BRANCH=$(printf '%q' "${BRANCH}")
export HEALTH_RETRIES=$(printf '%q' "${HEALTH_RETRIES}")
export HEALTH_INTERVAL=$(printf '%q' "${HEALTH_INTERVAL}")
exec bash share/script/update.sh --local --skip-git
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
