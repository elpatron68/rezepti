# Rezepti

**Rezepte aus dem Netz — direkt nach Obsidian.**

Rezepti ist ein selbstgehosteter Webservice, der Rezepte aus URLs extrahiert und als Markdown-Notizen in einem lokalen Obsidian-Vault speichert. Einfach einen Link einfügen — von YouTube, Instagram, TikTok oder einer beliebigen Webseite — und Rezepti erledigt den Rest. LLMs laufen über [OpenRouter](https://openrouter.ai/); der Vault kann per Syncthing synchronisiert werden.

## Funktionsweise

```
URL  →  Klassifizierung  →  Inhalte abrufen  →  Rezept extrahieren  →  Obsidian
```

Rezepti nutzt OpenRouter-Modelle zur Extraktion und Übersetzung. Alle Rezepte werden auf Deutsch ausgegeben.

### Extraktionspfade

| Priorität | Methode | Beschreibung |
|-----------|---------|--------------|
| 1 | **schema.org/Recipe** | JSON-LD-Parsing (schnellster Pfad, nur Web) |
| 2 | **Text → LLM** | Untertitel, Seitentext oder Beschreibung via OpenRouter |
| 3 | **Audio → Whisper → LLM** | Audiodatei transkribieren, dann extrahieren (optional, Host-Tools) |
| 4 | **Bild → Vision-LLM** | Bild mit Vision-Modell analysieren (Fallback) |

## Unterstützte Quellen

- **YouTube** — Untertitel, Audio-Transkription oder Thumbnails
- **Instagram** — Reels und Posts
- **TikTok** — Videos
- **Web** — Beliebige Rezept-Webseiten (schema.org bevorzugt)

## Voraussetzungen

- [Node.js](https://nodejs.org/) (v20+) **oder** [Docker](https://docs.docker.com/)/Compose
- Ein [OpenRouter API Key](https://openrouter.ai/keys)
- Ein lokaler [Obsidian](https://obsidian.md/)-Vault (schreibbarer Pfad)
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
```

```bash
docker compose up -d --build
```

- Rezepti: [http://localhost:3000](http://localhost:3000)

`OBSIDIAN_HOST_PATH` sollte auf deinen bestehenden Obsidian-/Syncthing-Ordner zeigen. Läuft Syncthing schon auf dem Host, brauchst du den Compose-Service nicht.

Optionaler Syncthing-Container (nur wenn kein Host-Syncthing Port 8384 belegt):

```bash
docker compose --profile syncthing up -d
```

Dann UI unter [http://localhost:8384](http://localhost:8384), Ordner `/data1` freigeben.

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

## Starten (ohne Docker)

```bash
npm run dev      # Entwicklung mit Hot Reload
npm run build && npm start   # Produktion
```

Dann im Browser öffnen: `http://localhost:3000`

## API

### `GET /api/extract?url=<URL>`

Streamt den Fortschritt via Server-Sent Events (SSE).

**Events:** `classifying` → `fetching` → `transcribing` → `extracting` → `exporting` → `done`

```bash
curl -N "http://localhost:3000/api/extract?url=https://example.com/recipe"
```

### `GET /api/health`

Health-Check — prüft Server, OpenRouter-Key und Obsidian-Vault.

## Tech-Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/)
- **Transkription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML-Parsing:** [cheerio](https://cheerio.js.org/)
- **Validierung:** [Zod](https://zod.dev/)
- **Export:** Lokale Markdown-Dateien in Obsidian-Vault
- **Sync:** [Syncthing](https://syncthing.net/) (Docker-Compose)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)

## Lizenz

MIT

---

# English

**Extract recipes from the web — straight to Obsidian.**

Rezepti is a self-hosted web service that extracts recipes from URLs and saves them as Markdown notes in a local Obsidian vault. LLMs run via [OpenRouter](https://openrouter.ai/); the vault can be synced with Syncthing.

## How It Works

```
URL  →  Classify  →  Fetch content  →  Extract recipe  →  Obsidian
```

Rezepti uses OpenRouter models for extraction and translation. All recipes are output in German.

### Extraction Paths

| Priority | Method | Description |
|----------|--------|-------------|
| 1 | **schema.org/Recipe** | JSON-LD parsing (fastest path, web only) |
| 2 | **Text → LLM** | Subtitles, page text, or description via OpenRouter |
| 3 | **Audio → Whisper → LLM** | Transcribe audio, then extract (optional, host tools) |
| 4 | **Image → Vision LLM** | Analyze image with vision model (fallback) |

## Supported Sources

- **YouTube** — Subtitles, audio transcription, or thumbnails
- **Instagram** — Reels and posts
- **TikTok** — Videos
- **Web** — Any recipe website (schema.org preferred)

## Prerequisites

- [Node.js](https://nodejs.org/) (v20+) **or** [Docker](https://docs.docker.com/)/Compose
- An [OpenRouter API key](https://openrouter.ai/keys)
- A local [Obsidian](https://obsidian.md/) vault (writable path)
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
```

```bash
docker compose up -d --build
```

- Rezepti: [http://localhost:3000](http://localhost:3000)

Point `OBSIDIAN_HOST_PATH` at your existing Obsidian/Syncthing folder. If Syncthing already runs on the host, skip the Compose Syncthing service.

Optional Syncthing container (only if host Syncthing is not using port 8384):

```bash
docker compose --profile syncthing up -d
```

Then open [http://localhost:8384](http://localhost:8384) and share `/data1`.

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

## Start (without Docker)

```bash
npm run dev
npm run build && npm start
```

Then open: `http://localhost:3000`

## API

### `GET /api/extract?url=<URL>`

Streams progress via Server-Sent Events (SSE).

### `GET /api/health`

Health check — verifies server, OpenRouter key, and Obsidian vault.

## Tech Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **Server:** [Hono](https://hono.dev/)
- **LLM:** [OpenRouter](https://openrouter.ai/)
- **Transcription:** [whisper-cpp](https://github.com/ggerganov/whisper.cpp) (optional)
- **HTML parsing:** [cheerio](https://cheerio.js.org/)
- **Validation:** [Zod](https://zod.dev/)
- **Export:** Local Markdown files in Obsidian vault
- **Sync:** [Syncthing](https://syncthing.net/) (Docker Compose)
- **Frontend:** Vanilla JS + [Tailwind CSS](https://tailwindcss.com/) (CDN)

## License

MIT
