# R.O.S.T.

**Rezepti-Obsidian-Synchthing-Tailscale**

Rezepte aus dem Netz — direkt nach Obsidian.

R.O.S.T. extrahiert Rezepte aus URLs (YouTube, Instagram, TikTok, Web) und speichert sie als Markdown-Notizen in einem lokalen Obsidian-Vault. LLMs laufen über [OpenRouter](https://openrouter.ai/). Der empfohlene Betrieb ist Docker Compose mit Tailscale Serve (HTTPS im Tailnet) und optional Syncthing für den Vault.

## Architektur (Docker-Stack)

```mermaid
flowchart TD
    Browser["Browser / Tailnet"]
    TS["Tailscale Serve<br/>(HTTPS :443)"]
    ROST["R.O.S.T.<br/>Hono + yt-dlp"]
    Proxy["Proxy<br/>(optional YTDLP_PROXY)"]
    Sources["YouTube / Instagram / TikTok / Web"]
    Vault["Obsidian Vault<br/>(Host-Pfad)"]
    Sync["Syncthing<br/>(Host oder Compose-Profil)"]

    Browser --> TS
    TS <-->|shared netns<br/>localhost:3000| ROST
    ROST -->|yt-dlp| Sources
    ROST -.->|optional| Proxy
    Proxy -.-> Sources
    ROST -->|schreibt .md| Vault
    Vault -.->|optional| Sync
```

| Service | Rolle |
|---------|--------|
| **tailscale** | Sidecar mit Auth-Key; Serve proxied HTTPS auf Rezepti (`127.0.0.1:3000`) |
| **rezepti** | Extraktion + OpenRouter + Markdown-Export; `network_mode: service:tailscale` |
| **syncthing** | Optional (`--profile syncthing` + `docker-compose.syncthing.yml`); Tailscale-Netns, Serve `:8384` |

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
git clone https://github.com/keno303/rezepti.git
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
```

```bash
docker compose up -d --build
```

- Lokal: [http://localhost:3000](http://localhost:3000)
- Tailnet: `https://rezepti.<dein-tailnet>.ts.net`

Serve-Config: [`tailscale/serve.json`](tailscale/serve.json). State liegt im Volume `tailscale-state`.

`OBSIDIAN_HOST_PATH` sollte auf deinen bestehenden Obsidian-Ordner zeigen (derselbe, den Syncthing ggf. schon sync’t).

### Optionaler Syncthing-Container

Läuft im Tailscale-Netns, damit die UI im Tailnet per Serve erreichbar ist (`https://<host>:8384`). Nur starten, wenn kein Host-Syncthing Port 8384 belegt:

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
git clone https://github.com/keno303/rezepti.git
cd rezepti
npm install
cp .env.example .env
```

`.env` bearbeiten:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=google/gemini-2.5-flash
OPENROUTER_VISION_MODEL=google/gemini-2.5-flash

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

Separates Paket unter [`share/`](share/) — Deploy auf einem **anderen LXC**, erreichbar für R.O.S.T. über das interne Netz. Öffentlich nur **Einzel-Links** mit unguessable IDs (`/r/{id}`); kein Index, keine Galerie. Crawler werden per `robots.txt`, `X-Robots-Tag`, Meta-Robots und Bot-UA-Blockade ausgeschlossen.

```mermaid
flowchart LR
  User["Browser Tailnet"]
  Rost["R.O.S.T."]
  Share["Share-App"]
  DB["SQLite"]

  User -->|"Teilen"| Rost
  Rost -->|"POST /api/recipes<br/>Bearer Token"| Share
  Share --> DB
  User -->|"Bookmark /r/id"| Share
```

In der R.O.S.T.-`.env`:

```env
SHARE_APP_URL=http://10.0.0.x:3080
SHARE_API_TOKEN=langes-gemeinsames-secret
```

Share-App (auf dem anderen LXC):

```bash
cd share
cp .env.example .env
# SHARE_API_TOKEN, SHARE_PUBLIC_BASE_URL setzen
docker compose up -d --build
```

Öffentliches HTTPS über Reverse-Proxy auf dem Share-LXC (nicht Teil dieses Repos). `SHARE_PUBLIC_BASE_URL` ist die URL, die in Bookmarks/Zwischenablage landet.

## Tech-Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/) (Default: `google/gemini-2.5-flash`)
- **Download:** [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org/) (optional `YTDLP_PROXY` für VPS)
- **Transkription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML-Parsing:** [cheerio](https://cheerio.js.org/)
- **Validierung:** [Zod](https://zod.dev/)
- **Export:** Markdown + YAML-Frontmatter in Obsidian
- **Netz:** [Tailscale Serve](https://tailscale.com/kb/1312/serve) (Docker-Sidecar)
- **Vault-Sync:** [Syncthing](https://syncthing.net/) (Host oder Compose-Profil)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)
- **Share:** separates Hono-Paket in [`share/`](share/) (SQLite, unguessable Links)

## Lizenz

MIT

---

# English

# R.O.S.T.

**Rezepti-Obsidian-Synchthing-Tailscale**

Extract recipes from the web — straight to Obsidian.

R.O.S.T. extracts recipes from URLs (YouTube, Instagram, TikTok, web) and saves them as Markdown notes in a local Obsidian vault. LLMs run via [OpenRouter](https://openrouter.ai/). The recommended setup is Docker Compose with Tailscale Serve (HTTPS on your tailnet) and optional Syncthing for the vault.

## Architecture (Docker stack)

```mermaid
flowchart TD
    Browser["Browser / Tailnet"]
    TS["Tailscale Serve<br/>(HTTPS :443)"]
    ROST["R.O.S.T.<br/>Hono + yt-dlp"]
    Proxy["Proxy<br/>(optional YTDLP_PROXY)"]
    Sources["YouTube / Instagram / TikTok / Web"]
    Vault["Obsidian Vault<br/>(host path)"]
    Sync["Syncthing<br/>(host or Compose profile)"]

    Browser --> TS
    TS <-->|shared netns<br/>localhost:3000| ROST
    ROST -->|yt-dlp| Sources
    ROST -.->|optional| Proxy
    Proxy -.-> Sources
    ROST -->|writes .md| Vault
    Vault -.->|optional| Sync
```

| Service | Role |
|---------|------|
| **tailscale** | Sidecar with auth key; Serve proxies HTTPS to Rezepti (`127.0.0.1:3000`) |
| **rezepti** | Extraction + OpenRouter + Markdown export; `network_mode: service:tailscale` |
| **syncthing** | Optional (`--profile syncthing` + `docker-compose.syncthing.yml`); Tailscale netns, Serve `:8384` |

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
git clone https://github.com/keno303/rezepti.git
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
```

```bash
docker compose up -d --build
```

- Local: [http://localhost:3000](http://localhost:3000)
- Tailnet: `https://rezepti.<your-tailnet>.ts.net`

Serve config: [`tailscale/serve.json`](tailscale/serve.json). State lives in the `tailscale-state` volume.

Point `OBSIDIAN_HOST_PATH` at your existing Obsidian folder (the one Syncthing may already sync).

### Optional Syncthing container

Runs in the Tailscale netns so the UI is reachable on the tailnet via Serve (`https://<host>:8384`). Only if host Syncthing is not using port 8384:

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
git clone https://github.com/keno303/rezepti.git
cd rezepti
npm install
cp .env.example .env
```

Edit `.env`:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=google/gemini-2.5-flash
OPENROUTER_VISION_MODEL=google/gemini-2.5-flash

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

Separate package under [`share/`](share/) — deploy on **another LXC**, reachable from R.O.S.T. on the internal network. Public surface is **individual links** with unguessable IDs (`/r/{id}`) only; no index or gallery. Crawlers are blocked via `robots.txt`, `X-Robots-Tag`, meta robots, and bot User-Agent filtering.

Set in R.O.S.T. `.env`:

```env
SHARE_APP_URL=http://10.0.0.x:3080
SHARE_API_TOKEN=long-shared-secret
```

On the share LXC:

```bash
cd share
cp .env.example .env
# set SHARE_API_TOKEN, SHARE_PUBLIC_BASE_URL
docker compose up -d --build
```

Terminate public HTTPS with a reverse proxy on the share host. `SHARE_PUBLIC_BASE_URL` is what users bookmark/copy.

## Tech Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/) (default: `google/gemini-2.5-flash`)
- **Download:** [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org/) (optional `YTDLP_PROXY` für VPS)
- **Transcription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML parsing:** [cheerio](https://cheerio.js.org/)
- **Validation:** [Zod](https://zod.dev/)
- **Export:** Markdown + YAML frontmatter in Obsidian
- **Network:** [Tailscale Serve](https://tailscale.com/kb/1312/serve) (Docker sidecar)
- **Vault sync:** [Syncthing](https://syncthing.net/) (host or Compose profile)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)
- **Share:** separate Hono package in [`share/`](share/) (SQLite, unguessable links)

## License

MIT
