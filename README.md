# R.O.S.T.

[![CI](https://github.com/elpatron68/rezepti/actions/workflows/ci.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/ci.yml)
[![Deploy R.O.S.T.](https://github.com/elpatron68/rezepti/actions/workflows/deploy-rost.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/deploy-rost.yml)
[![Deploy Share](https://github.com/elpatron68/rezepti/actions/workflows/deploy-share.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/deploy-share.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Obsidian](https://img.shields.io/badge/Obsidian-7C3AED?logo=obsidian&logoColor=white)](https://obsidian.md/)
[![Tailscale](https://img.shields.io/badge/Tailscale-Serve-242424?logo=tailscale&logoColor=white)](https://tailscale.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](#lizenz)

**Rezepti-Obsidian-Synchthing-Tailscale**

Rezepte aus dem Netz — direkt nach Obsidian.

R.O.S.T. extrahiert Rezepte aus URLs (YouTube, Instagram, TikTok, Web) und speichert sie als Markdown-Notizen in einem lokalen Obsidian-Vault. LLMs laufen über [OpenRouter](https://openrouter.ai/). Der empfohlene Betrieb ist Docker Compose mit Tailscale Serve (HTTPS im Tailnet), optional Syncthing für den Vault und einer separaten Share-App für öffentliche Einzel-Links.

## Architektur (Docker-Stack)

```mermaid
flowchart TD
    BrowserTS["Browser<br/>Tailnet"]
    BrowserPub["Browser<br/>Internet"]
    TS["Tailscale Serve<br/>HTTPS :443 / :8384"]
    ROST["R.O.S.T.<br/>Hono + yt-dlp"]
    Proxy["Proxy<br/>optional YTDLP_PROXY"]
    Sources["YouTube / Instagram / TikTok / Web"]
    Vault["Obsidian Vault<br/>Host-Pfad"]
    Sync["Syncthing<br/>Host oder Compose-Profil"]
    Nginx["Reverse-Proxy<br/>öffentliches HTTPS"]
    Share["Share-App<br/>anderer LXC :3080"]
    DB["SQLite"]

    BrowserTS --> TS
    TS <-->|shared netns<br/>localhost:3000| ROST
    TS -.->|optional Serve<br/>localhost:8384| Sync
    ROST -->|yt-dlp| Sources
    ROST -.->|optional| Proxy
    Proxy -.-> Sources
    ROST -->|schreibt .md| Vault
    Vault -.->|optional| Sync
    BrowserTS -->|"Extraktion (+ Auto-Share)"| ROST
    ROST -->|"POST /api/recipes<br/>intern + Bearer"| Share
    Share --> DB
    BrowserPub --> Nginx
    Nginx -->|proxy_pass :3080| Share
    BrowserPub -->|"GET /r/id"| Nginx
```

| Service | Rolle |
|---------|--------|
| **tailscale** | Sidecar mit Auth-Key; Serve proxied HTTPS auf Rezepti (`127.0.0.1:3000`) und optional Syncthing-UI (`:8384`) |
| **rezepti** | Extraktion + OpenRouter + Markdown-Export + Share-Proxy; `network_mode: service:tailscale` |
| **syncthing** | Optional (`--profile syncthing` + `docker-compose.syncthing.yml`); Tailscale-Netns, Serve `:8384` |
| **share** | Separates Paket [`share/`](share/) auf **anderem LXC**; öffentlich nur `/r/{id}` hinter Reverse-Proxy |

Lokal bleibt die App unter [http://localhost:3000](http://localhost:3000) erreichbar. Im Tailnet unter `https://<TS_HOSTNAME>.<tailnet>.ts.net`.

## Funktionsweise

```
URL  →  Klassifizierung  →  Inhalte abrufen  →  Rezept extrahieren  →  Obsidian
```

Rezepte werden in der Browser-Sprache ausgegeben (Englisch oder Deutsch).

### Extraktionspfade

| Priorität | Methode | Beschreibung |
|-----------|---------|--------------|
| 1 | **schema.org/Recipe** | JSON-LD-Parsing (schnellster Pfad, nur Web) |
| 2 | **Text → LLM** | Untertitel, Seitentext oder Beschreibung via OpenRouter |
| 3 | **Audio → Whisper → LLM** | Audiodatei transkribieren, dann extrahieren (optional) |
| 4 | **Bild → Vision-LLM** | Bild mit Vision-Modell analysieren (Fallback) |

## Unterstützte Quellen

- **YouTube** — Untertitel, Audio-Transkription oder Thumbnails
- **Instagram** — Reels und Posts
- **TikTok** — Videos
- **Web** — Beliebige Rezept-Webseiten (schema.org bevorzugt)

## Voraussetzungen

- [Docker](https://docs.docker.com/)/Compose (empfohlen) **oder** [Node.js](https://nodejs.org/) (v20+)
- [OpenRouter API Key](https://openrouter.ai/keys)
- [Tailscale Auth Key](https://login.tailscale.com/admin/settings/keys) (für Docker-Stack)
- Schreibbarer [Obsidian](https://obsidian.md/)-Vault auf dem Host
- Ohne Docker zusätzlich: [yt-dlp](https://github.com/yt-dlp/yt-dlp), [ffmpeg](https://ffmpeg.org/), optional [whisper-cpp](https://github.com/ggerganov/whisper.cpp)

## Schnellstart mit Docker

```bash
git clone https://github.com/elpatron68/rezepti.git
cd rezepti
cp .env.example .env
```

In `.env` setzen:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OBSIDIAN_HOST_PATH=/pfad/zu/deinem/obsidian-vault
TS_AUTHKEY=tskey-auth-...
TS_HOSTNAME=rezepti
# Optional auf VPS, wenn YouTube die Server-IP blockiert:
# YTDLP_PROXY=socks5://user:pass@proxy-host:1080
# Optional öffentliches Teilen (Share-App auf anderem LXC; Auto-Link beim Export):
# SHARE_APP_URL=http://10.0.0.x:3080
# SHARE_API_TOKEN=langes-gemeinsames-secret
```

```bash
docker compose up -d --build
```

Updates auf dem Deploy-Host: [`script/update.sh`](script/update.sh) (lokal oder `./script/update.sh --remote`).

- Lokal: [http://localhost:3000](http://localhost:3000)
- Tailnet: `https://rezepti.<dein-tailnet>.ts.net`

Serve-Config: [`tailscale/serve.json`](tailscale/serve.json). State liegt im Volume `tailscale-state`.

`OBSIDIAN_HOST_PATH` sollte auf deinen bestehenden Obsidian-Ordner zeigen (derselbe, den Syncthing ggf. schon synct).

### Optionaler Syncthing-Container

Läuft im Tailscale-Netz, damit die UI im Tailnet per Serve erreichbar ist (`https://<TS_HOSTNAME>.<tailnet>.ts.net:8384`). Nur starten, wenn kein Host-Syncthing Port 8384 belegt:

```bash
docker compose -f docker-compose.yml -f docker-compose.syncthing.yml --profile syncthing up -d
```

Oder in `.env`: `COMPOSE_PROFILES=syncthing` und dieselbe `-f`-Kombination nutzen.

- Lokal/LAN: [http://localhost:8384](http://localhost:8384)
- Tailnet: `https://<TS_HOSTNAME>.<tailnet>.ts.net:8384`
- Vault-Ordner im Container: `/data1`

Das Frontend zeigt den Syncthing-Link nur, wenn die UI erreichbar ist.

## Installation ohne Docker

```bash
git clone https://github.com/elpatron68/rezepti.git
cd rezepti
npm install
cp .env.example .env
```

`.env` bearbeiten:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=google/gemini-3.5-flash-lite
OPENROUTER_VISION_MODEL=google/gemini-3.5-flash-lite

OBSIDIAN_VAULT_PATH=/pfad/zum/vault
OBSIDIAN_RECIPES_FOLDER=Rezepte

PORT=3000
```

```bash
npm run dev                 # Entwicklung
npm run build && npm start  # Produktion
```

→ [http://localhost:3000](http://localhost:3000)

## API

### `GET /api/extract?url=<URL>`

Streamt den Fortschritt via Server-Sent Events (SSE).

**Events:** `classifying` → `fetching` → `transcribing` → `extracting` → `exporting` → `done` (Fehler: `fail`)

```bash
curl -N "http://localhost:3000/api/extract?url=https://example.com/recipe"
```

### `GET /api/config`

Öffentliche Frontend-Config (z. B. `syncthingUiPort`, `shareEnabled`).

### `POST /api/share`

Publiziert ein extrahiertes Rezept an die Share-App (Proxy; Token bleibt serverseitig). Body: `{ recipe, sourceUrl, locale? }` → `{ url }`.

### `GET /api/health`

Prüft Server, OpenRouter-Key, Obsidian-Vault und ob Share konfiguriert ist.

## Share-App (außerhalb Tailnet)

Separates Paket unter [`share/`](share/) — Deploy auf einem **anderen LXC**, von R.O.S.T. nur über das **interne Netz** erreichbar (`SHARE_APP_URL`). Öffentlich nur **Einzel-Links** mit unguessable IDs (`/r/{id}`); kein Index, keine Galerie. Crawler werden per `robots.txt`, `X-Robots-Tag`, Meta-Robots und Bot-UA-Blockade ausgeschlossen.

```mermaid
flowchart LR
    UserTS["Browser<br/>Tailnet"]
    UserPub["Browser<br/>Internet"]
    Rost["R.O.S.T.<br/>Tailnet-LXC"]
    Share["Share-App<br/>:3080"]
    DB["SQLite<br/>Volume"]
    Proxy["Reverse-Proxy<br/>z.B. OpenResty/Nginx"]

    UserTS -->|"Extraktion (+ Auto-Share)"| Rost
    Rost -->|"POST /api/recipes<br/>Bearer Token<br/>intern"| Share
    Share --> DB
    UserPub -->|"https://…/r/id"| Proxy
    Proxy -->|proxy_pass| Share
```

Ablauf: Nach erfolgreicher Extraktion erstellt R.O.S.T. automatisch einen Share-Link (wenn konfiguriert), schreibt ihn ins Obsidian-Markdown und zeigt ihn im UI. Manuelles „Teilen“ bleibt als Fallback. Öffentliche Leser brauchen keinen Tailnet-Zugang.

In der R.O.S.T.-`.env`:

```env
SHARE_APP_URL=http://10.0.0.x:3080
SHARE_API_TOKEN=langes-gemeinsames-secret
```

Share-App auf dem anderen LXC (Beispiel-Pfad `/opt/apps/rosti-share` mit Inhalt von [`share/`](share/)):

```bash
# share/.env
SHARE_API_TOKEN=langes-gemeinsames-secret   # identisch zu R.O.S.T.
SHARE_PUBLIC_BASE_URL=https://rezepte.example.com
SHARE_PORT=3080

docker compose up -d --build
```

Öffentliches HTTPS über einen Reverse-Proxy (oft auf einem eigenen Proxy-LXC, nicht Teil dieses Repos) → `http://<share-host>:3080`. `SHARE_PUBLIC_BASE_URL` ist die URL, die in Bookmarks/Zwischenablage landet.

## CI/CD

Zwei **getrennte Deployment-Ziele** (eigene Workflows, eigene LXCs):

| Workflow | Ziel | Auto-Trigger auf `main` | Manuell |
|----------|------|-------------------------|---------|
| [`ci.yml`](.github/workflows/ci.yml) | Typecheck Root + `share/` | Push / PR | — |
| [`deploy-rost.yml`](.github/workflows/deploy-rost.yml) | R.O.S.T.-LXC | Änderungen außerhalb `share/` | `workflow_dispatch` |
| [`deploy-share.yml`](.github/workflows/deploy-share.yml) | Share-LXC | Änderungen unter `share/` | `workflow_dispatch` |

Beide Deploys nutzen **WireGuard**. R.O.S.T.: SSH + `git pull` im Monorepo. Share: **rsync** des Pakets `share/` nach `/opt/apps/rosti-share` (`.env` bleibt), dann Docker-Rebuild. Gemeinsame Concurrency-Gruppe `deploy-wireguard`.

```mermaid
flowchart LR
  GHA["GitHub Actions"]
  WG["WireGuard"]
  Rost["R.O.S.T. LXC"]
  Share["Share LXC<br/>/opt/apps/rosti-share"]

  GHA -->|"deploy-rost"| WG
  GHA -->|"deploy-share"| WG
  WG -->|"SSH git pull + update.sh"| Rost
  WG -->|"rsync share/ + compose"| Share
```

### Secrets (Repository)

| Secret | Inhalt |
|--------|--------|
| `WG_CONFIG` | Vollständige `wg-quick`-Client-Config (inkl. PrivateKey, Peer, AllowedIPs) |
| `DEPLOY_SSH_KEY` | SSH-Private-Key (Pubkey auf **beiden** LXCs) |

Beispiel-`WG_CONFIG` (`AllowedIPs` so setzen, dass beide LXC-IPs erreichbar sind):

```ini
[Interface]
PrivateKey = <ci-client-private-key>
Address = 10.10.10.2/32

[Peer]
PublicKey = <server-public-key>
Endpoint = <öffentliche-wg-ip-oder-dns>:51820
AllowedIPs = 10.0.0.0/24, 10.10.10.0/24
PersistentKeepalive = 25
```

### Variables (Repository)

| Variable | Beispiel | Zweck |
|----------|----------|--------|
| `ROST_SSH_HOST` | `root@10.0.0.12` | SSH-Ziel R.O.S.T. (**Deploy R.O.S.T.**) |
| `SHARE_SSH_HOST` | `root@10.0.0.13` | SSH-Ziel Share-App (**Deploy Share**) |
| `ROST_DIR` | `/opt/apps/rost` | Repo-Pfad R.O.S.T.-LXC (optional) |
| `SHARE_DIR` | `/opt/apps/rosti-share` | Repo-Pfad Share-LXC (optional) |
| `ROST_PING_HOST` | `10.0.0.12` | Ping nach WG-Up für R.O.S.T. (optional) |
| `SHARE_PING_HOST` | `10.0.0.13` | Ping nach WG-Up für Share (optional) |
| `WG_PING_HOSTS` | `10.0.0.12,10.0.0.13` | Fallback-Ping für beide (optional) |

Voraussetzungen je LXC: Git-Clone, `.env`, Docker, Deploy-Pubkey in `authorized_keys`. WireGuard-Endpoint muss von GitHub Actions per UDP erreichbar sein.

## Tech-Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/) (Default: `google/gemini-3.5-flash-lite`)
- **Download:** [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org/) (optional `YTDLP_PROXY` für VPS)
- **Transkription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML-Parsing:** [cheerio](https://cheerio.js.org/)
- **Validierung:** [Zod](https://zod.dev/)
- **Export:** Markdown + YAML-Frontmatter in Obsidian
- **Netz:** [Tailscale Serve](https://tailscale.com/kb/1312/serve) (Docker-Sidecar für App-Zugang)
- **CI/CD-Netz:** WireGuard-Tunnel von GitHub Actions ins interne Netz
- **Vault-Sync:** [Syncthing](https://syncthing.net/) (Host oder Compose-Profil)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)
- **Share:** separates Hono-Paket in [`share/`](share/) (SQLite, unguessable Links, Reverse-Proxy für öffentliches HTTPS)

## Lizenz

MIT

---

# English

# R.O.S.T.

[![CI](https://github.com/elpatron68/rezepti/actions/workflows/ci.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/ci.yml)
[![Deploy R.O.S.T.](https://github.com/elpatron68/rezepti/actions/workflows/deploy-rost.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/deploy-rost.yml)
[![Deploy Share](https://github.com/elpatron68/rezepti/actions/workflows/deploy-share.yml/badge.svg)](https://github.com/elpatron68/rezepti/actions/workflows/deploy-share.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Obsidian](https://img.shields.io/badge/Obsidian-7C3AED?logo=obsidian&logoColor=white)](https://obsidian.md/)
[![Tailscale](https://img.shields.io/badge/Tailscale-Serve-242424?logo=tailscale&logoColor=white)](https://tailscale.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](#license)

**Rezepti-Obsidian-Synchthing-Tailscale**

Extract recipes from the web — straight to Obsidian.

R.O.S.T. extracts recipes from URLs (YouTube, Instagram, TikTok, web) and saves them as Markdown notes in a local Obsidian vault. LLMs run via [OpenRouter](https://openrouter.ai/). The recommended setup is Docker Compose with Tailscale Serve (HTTPS on your tailnet), optional Syncthing for the vault, and a separate share app for public single-recipe links.

## Architecture (Docker stack)

```mermaid
flowchart TD
    BrowserTS["Browser<br/>Tailnet"]
    BrowserPub["Browser<br/>Internet"]
    TS["Tailscale Serve<br/>HTTPS :443 / :8384"]
    ROST["R.O.S.T.<br/>Hono + yt-dlp"]
    Proxy["Proxy<br/>optional YTDLP_PROXY"]
    Sources["YouTube / Instagram / TikTok / Web"]
    Vault["Obsidian Vault<br/>host path"]
    Sync["Syncthing<br/>host or Compose profile"]
    Nginx["Reverse proxy<br/>public HTTPS"]
    Share["Share app<br/>other LXC :3080"]
    DB["SQLite"]

    BrowserTS --> TS
    TS <-->|shared netns<br/>localhost:3000| ROST
    TS -.->|optional Serve<br/>localhost:8384| Sync
    ROST -->|yt-dlp| Sources
    ROST -.->|optional| Proxy
    Proxy -.-> Sources
    ROST -->|writes .md| Vault
    Vault -.->|optional| Sync
    BrowserTS -->|"Extract (+ auto-share)"| ROST
    ROST -->|"POST /api/recipes<br/>internal + Bearer"| Share
    Share --> DB
    BrowserPub --> Nginx
    Nginx -->|proxy_pass :3080| Share
    BrowserPub -->|"GET /r/id"| Nginx
```

| Service | Role |
|---------|------|
| **tailscale** | Sidecar with auth key; Serve proxies HTTPS to Rezepti (`127.0.0.1:3000`) and optional Syncthing UI (`:8384`) |
| **rezepti** | Extraction + OpenRouter + Markdown export + share proxy; `network_mode: service:tailscale` |
| **syncthing** | Optional (`--profile syncthing` + `docker-compose.syncthing.yml`); Tailscale netns, Serve `:8384` |
| **share** | Separate package [`share/`](share/) on **another LXC**; public surface only `/r/{id}` behind a reverse proxy |

Local access stays at [http://localhost:3000](http://localhost:3000). On the tailnet: `https://<TS_HOSTNAME>.<tailnet>.ts.net`.

## How It Works

```
URL  →  Classify  →  Fetch content  →  Extract recipe  →  Obsidian
```

Recipes are output in the browser language (English or German).

### Extraction Paths

| Priority | Method | Description |
|----------|--------|-------------|
| 1 | **schema.org/Recipe** | JSON-LD parsing (fastest path, web only) |
| 2 | **Text → LLM** | Subtitles, page text, or description via OpenRouter |
| 3 | **Audio → Whisper → LLM** | Transcribe audio, then extract (optional) |
| 4 | **Image → Vision LLM** | Analyze image with vision model (fallback) |

## Supported Sources

- **YouTube** — Subtitles, audio transcription, or thumbnails
- **Instagram** — Reels and posts
- **TikTok** — Videos
- **Web** — Any recipe website (schema.org preferred)

## Prerequisites

- [Docker](https://docs.docker.com/)/Compose (recommended) **or** [Node.js](https://nodejs.org/) (v20+)
- [OpenRouter API key](https://openrouter.ai/keys)
- [Tailscale auth key](https://login.tailscale.com/admin/settings/keys) (for Docker stack)
- Writable [Obsidian](https://obsidian.md/) vault on the host
- Without Docker also: [yt-dlp](https://github.com/yt-dlp/yt-dlp), [ffmpeg](https://ffmpeg.org/), optional [whisper-cpp](https://github.com/ggerganov/whisper.cpp)

## Quick start with Docker

```bash
git clone https://github.com/elpatron68/rezepti.git
cd rezepti
cp .env.example .env
```

Set in `.env`:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OBSIDIAN_HOST_PATH=/path/to/your/obsidian-vault
TS_AUTHKEY=tskey-auth-...
TS_HOSTNAME=rezepti
# Optional on a VPS when YouTube blocks the server IP:
# YTDLP_PROXY=socks5://user:pass@proxy-host:1080
# Optional public sharing (share app on another LXC; auto-link on export):
# SHARE_APP_URL=http://10.0.0.x:3080
# SHARE_API_TOKEN=long-shared-secret
```

```bash
docker compose up -d --build
```

Host updates: [`script/update.sh`](script/update.sh) (local or `./script/update.sh --remote`).

- Local: [http://localhost:3000](http://localhost:3000)
- Tailnet: `https://rezepti.<your-tailnet>.ts.net`

Serve config: [`tailscale/serve.json`](tailscale/serve.json). State lives in the `tailscale-state` volume.

Point `OBSIDIAN_HOST_PATH` at your existing Obsidian folder (the one Syncthing may already sync).

### Optional Syncthing container

Runs in the Tailscale netns so the UI is reachable on the tailnet via Serve (`https://<TS_HOSTNAME>.<tailnet>.ts.net:8384`). Only if host Syncthing is not using port 8384:

```bash
docker compose -f docker-compose.yml -f docker-compose.syncthing.yml --profile syncthing up -d
```

Or set `COMPOSE_PROFILES=syncthing` in `.env` and use the same `-f` files.

- Local/LAN: [http://localhost:8384](http://localhost:8384)
- Tailnet: `https://<TS_HOSTNAME>.<tailnet>.ts.net:8384`
- Vault folder in the container: `/data1`

The frontend only shows the Syncthing link when the UI is reachable.

## Installation without Docker

```bash
git clone https://github.com/elpatron68/rezepti.git
cd rezepti
npm install
cp .env.example .env
```

Edit `.env`:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=google/gemini-3.5-flash-lite
OPENROUTER_VISION_MODEL=google/gemini-3.5-flash-lite

OBSIDIAN_VAULT_PATH=/path/to/vault
OBSIDIAN_RECIPES_FOLDER=Rezepte

PORT=3000
```

```bash
npm run dev
npm run build && npm start
```

→ [http://localhost:3000](http://localhost:3000)

## API

### `GET /api/extract?url=<URL>`

Streams progress via Server-Sent Events (SSE).

**Events:** `classifying` → `fetching` → `transcribing` → `extracting` → `exporting` → `done` (errors: `fail`)

### `GET /api/config`

Public frontend config (e.g. `syncthingUiPort`, `shareEnabled`).

### `POST /api/share`

Publishes an extracted recipe to the share app (proxy; token stays server-side). Body: `{ recipe, sourceUrl, locale? }` → `{ url }`.

### `GET /api/health`

Checks server, OpenRouter key, Obsidian vault, and whether sharing is configured.

## Share app (outside the tailnet)

Separate package under [`share/`](share/) — deploy on **another LXC**, reachable from R.O.S.T. only on the **internal network** (`SHARE_APP_URL`). Public surface is **individual links** with unguessable IDs (`/r/{id}`) only; no index or gallery. Crawlers are blocked via `robots.txt`, `X-Robots-Tag`, meta robots, and bot User-Agent filtering.

```mermaid
flowchart LR
    UserTS["Browser<br/>Tailnet"]
    UserPub["Browser<br/>Internet"]
    Rost["R.O.S.T.<br/>tailnet LXC"]
    Share["Share app<br/>:3080"]
    DB["SQLite<br/>volume"]
    Proxy["Reverse proxy<br/>e.g. OpenResty/Nginx"]

    UserTS -->|"Extract (+ auto-share)"| Rost
    Rost -->|"POST /api/recipes<br/>Bearer token<br/>internal"| Share
    Share --> DB
    UserPub -->|"https://…/r/id"| Proxy
    Proxy -->|proxy_pass| Share
```

Flow: After a successful extraction, R.O.S.T. automatically creates a share link (when configured), writes it into the Obsidian Markdown, and shows it in the UI. Manual “Share” remains as a fallback. Public readers do not need Tailnet access.

Set in R.O.S.T. `.env`:

```env
SHARE_APP_URL=http://10.0.0.x:3080
SHARE_API_TOKEN=long-shared-secret
```

On the share LXC (example path `/opt/apps/rosti-share` with the contents of [`share/`](share/)):

```bash
# share/.env
SHARE_API_TOKEN=long-shared-secret   # same as R.O.S.T.
SHARE_PUBLIC_BASE_URL=https://recipes.example.com
SHARE_PORT=3080

docker compose up -d --build
```

Terminate public HTTPS with a reverse proxy (often on a dedicated proxy LXC; not part of this repo) → `http://<share-host>:3080`. `SHARE_PUBLIC_BASE_URL` is what users bookmark/copy.

## CI/CD

Two **separate deployment targets** (own workflows, own LXCs):

| Workflow | Target | Auto on `main` | Manual |
|----------|--------|----------------|--------|
| [`ci.yml`](.github/workflows/ci.yml) | Typecheck root + `share/` | Push / PR | — |
| [`deploy-rost.yml`](.github/workflows/deploy-rost.yml) | R.O.S.T. LXC | Changes outside `share/` | `workflow_dispatch` |
| [`deploy-share.yml`](.github/workflows/deploy-share.yml) | Share LXC | Changes under `share/` | `workflow_dispatch` |

Both deploys use **WireGuard**. R.O.S.T.: SSH + `git pull` in the monorepo. Share: **rsync** of `share/` to `/opt/apps/rosti-share` (keeps `.env`), then Docker rebuild. Shared concurrency group `deploy-wireguard`.

### Secrets

| Secret | Content |
|--------|---------|
| `WG_CONFIG` | Full `wg-quick` client config |
| `DEPLOY_SSH_KEY` | SSH private key (pubkey on **both** LXCs) |

### Variables

| Variable | Example | Purpose |
|----------|---------|---------|
| `ROST_SSH_HOST` | `root@10.0.0.12` | R.O.S.T. SSH target |
| `SHARE_SSH_HOST` | `root@10.0.0.13` | Share-app SSH target |
| `ROST_DIR` | `/opt/apps/rost` | Repo path on R.O.S.T. LXC (optional) |
| `SHARE_DIR` | `/opt/apps/rosti-share` | Repo path on share LXC (optional) |
| `ROST_PING_HOST` / `SHARE_PING_HOST` | `10.0.0.12` / `10.0.0.13` | Per-target ping (optional) |
| `WG_PING_HOSTS` | `10.0.0.12,10.0.0.13` | Fallback ping (optional) |

## Tech Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/) (default: `google/gemini-3.5-flash-lite`)
- **Download:** [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org/) (optional `YTDLP_PROXY` für VPS)
- **Transcription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML parsing:** [cheerio](https://cheerio.js.org/)
- **Validation:** [Zod](https://zod.dev/)
- **Export:** Markdown + YAML frontmatter in Obsidian
- **Network:** [Tailscale Serve](https://tailscale.com/kb/1312/serve) (Docker sidecar for app access)
- **CI/CD network:** WireGuard tunnel from GitHub Actions into the internal network
- **Vault sync:** [Syncthing](https://syncthing.net/) (host or Compose profile)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)
- **Share:** separate Hono package in [`share/`](share/) (SQLite, unguessable links, reverse proxy for public HTTPS)

## License

MIT
