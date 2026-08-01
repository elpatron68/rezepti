#!/usr/bin/env bash
# Vollständiges Update von R.O.S.T. auf dem LXC (git pull, rebuild, restart,
# Docker-Bereinigung, Health-Check).
#
# Auf dem LXC:
#   /opt/apps/rost/script/update.sh
#
# Vom Arbeitsrechner:
#   ./script/update.sh --remote
#   ROST_HOST=root@10.0.0.12 ROST_DIR=/opt/apps/rost ./script/update.sh --remote

set -euo pipefail

ROST_HOST="${ROST_HOST:-root@10.0.0.12}"
ROST_DIR="${ROST_DIR:-/opt/apps/rost}"
BRANCH="${ROST_BRANCH:-main}"
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-2}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

SKIP_GIT=0

log()  { printf '==> %s\n' "$*"; }
ok()   { printf '    ✓ %s\n' "$*"; }
warn() { printf '    ! %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: update.sh [--remote] [--local] [--skip-git] [--help]

  --local      Update im Repo ausführen (Standard)
  --remote     Per SSH auf dem LXC aktualisieren (ROST_HOST / ROST_DIR)
  --skip-git   Kein git pull (nur rebuild/restart/cleanup/health)
  --help       Diese Hilfe

Umgebung:
  ROST_HOST        SSH-Ziel (Default: root@10.0.0.12)
  ROST_DIR         App-Verzeichnis auf dem Host (Default: /opt/apps/rost)
  ROST_BRANCH      Git-Branch (Default: main)
  HEALTH_RETRIES   Health-Check Versuche (Default: 30)
  HEALTH_INTERVAL  Sekunden zwischen Versuchen (Default: 2)
EOF
}

COMPOSE_FILES=(-f docker-compose.yml)
PROFILE_ARGS=()

compose() {
  docker compose "${COMPOSE_FILES[@]}" "${PROFILE_ARGS[@]+"${PROFILE_ARGS[@]}"}" "$@"
}

load_env_port() {
  local port=3000 line
  if [[ -f .env ]]; then
    line="$(grep -E '^[[:space:]]*REZEPTI_PORT=' .env | tail -n1 || true)"
    if [[ -n "${line}" ]]; then
      port="${line#*=}"
      port="${port%%#*}"
      port="$(printf '%s' "${port}" | tr -d '[:space:]"'"'")"
    fi
  fi
  [[ "${port}" =~ ^[0-9]+$ ]] || port=3000
  printf '%s' "${port}"
}

detect_syncthing_profile() {
  COMPOSE_FILES=(-f docker-compose.yml)
  PROFILE_ARGS=()
  local want=0
  if [[ -f .env ]] && grep -Eq '^[[:space:]]*COMPOSE_PROFILES=.*(^|[,])syncthing([,]|$)' .env; then
    want=1
  elif docker ps --format '{{.Names}}' 2>/dev/null | grep -qx 'rezepti-syncthing'; then
    want=1
  fi
  if [[ "${want}" -eq 1 ]]; then
    PROFILE_ARGS=(--profile syncthing)
    if [[ -f docker-compose.syncthing.yml ]]; then
      COMPOSE_FILES+=(-f docker-compose.syncthing.yml)
    fi
  fi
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
        if printf '%s' "${body}" | grep -Eq '"openrouter"[[:space:]]*:[[:space:]]*false'; then
          warn "openrouter=false (OPENROUTER_API_KEY prüfen)"
        fi
        if printf '%s' "${body}" | grep -Eq '"obsidian"[[:space:]]*:[[:space:]]*false'; then
          warn "obsidian=false (Vault-Pfad / Rechte prüfen)"
        fi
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
  cd "${REPO_DIR}"

  command -v git >/dev/null || die "git fehlt"
  command -v docker >/dev/null || die "docker fehlt"
  command -v curl >/dev/null || die "curl fehlt"
  docker compose version >/dev/null 2>&1 || die "docker compose fehlt"
  [[ -f docker-compose.yml ]] || die "docker-compose.yml nicht in ${REPO_DIR}"
  [[ -f .env ]] || die ".env fehlt in ${REPO_DIR}"

  log "Repo: ${REPO_DIR}"
  log "Branch: ${BRANCH}"

  if [[ "${SKIP_GIT}" -eq 0 ]]; then
    log "Git: fetch + fast-forward"
    git fetch --prune origin
    git checkout "${BRANCH}"
    git pull --ff-only origin "${BRANCH}"
  else
    log "Git: übersprungen (--skip-git)"
  fi
  ok "$(git rev-parse --short HEAD) — $(git log -1 --pretty=format:'%s')"

  detect_syncthing_profile
  if ((${#PROFILE_ARGS[@]})); then
    ok "Syncthing-Profil aktiv (${COMPOSE_FILES[*]} ${PROFILE_ARGS[*]})"
  else
    ok "Ohne Syncthing-Profil"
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
  log "Remote-Update: ${ROST_HOST}:${ROST_DIR} (${BRANCH})"
  # Zuerst pullen, damit dieses Script auf dem LXC aktuell ist — danach rebuild.
  # shellcheck disable=SC2029
  ssh -o BatchMode=yes -o ConnectTimeout=10 "${ROST_HOST}" bash -s <<EOF
set -euo pipefail
cd $(printf '%q' "${ROST_DIR}")
git fetch --prune origin
git checkout $(printf '%q' "${BRANCH}")
git pull --ff-only origin $(printf '%q' "${BRANCH}")
export ROST_BRANCH=$(printf '%q' "${BRANCH}")
export HEALTH_RETRIES=$(printf '%q' "${HEALTH_RETRIES}")
export HEALTH_INTERVAL=$(printf '%q' "${HEALTH_INTERVAL}")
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
