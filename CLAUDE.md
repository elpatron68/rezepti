# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Rezepti is a TypeScript web service that extracts recipes from URLs (YouTube, Instagram, TikTok, web pages) and exports them as Markdown notes to a local Obsidian vault. Recipes are processed and output in German. It uses OpenRouter LLMs for extraction/translation, with fallback paths through schema.org parsing, audio transcription, and vision models. No Obsidian Sync or API is required; vault sync is external (e.g. Syncthing via Docker Compose).

## Commands

- `npm run dev` — Start dev server with hot reload (tsx watch)
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Start production server (`node dist/index.js`)
- `npx tsc` — Type-check (noEmit, strict mode)
- `docker compose up -d --build` — Run Rezepti + Syncthing
- `./script/update.sh --remote` — Deploy R.O.S.T. over SSH
- `./share/script/update.sh --remote` — Deploy share app over SSH

CI: `.github/workflows/ci.yml` (typecheck). CD: separate workflows `deploy-rost.yml` and `deploy-share.yml` (WireGuard → SSH → respective LXC). No test suite.

## Architecture

**Request flow:** HTTP request → Pipeline → Classifier → Fetcher → Processor → Obsidian export

The server (`src/index.ts`) exposes `GET /api/extract?url=...` which streams progress via SSE.

**Pipeline stages** (SSE events): classifying → fetching → transcribing → analyzing_image → extracting → exporting → done/error

**Key modules:**
- `src/pipeline.ts` — Orchestrator that routes through the extraction workflow
- `src/classifier.ts` — Determines URL source type (youtube/instagram/tiktok/web)
- `src/fetchers/` — Source-specific content downloaders (web.ts uses cheerio; others use yt-dlp via `ytdlp.ts` helper with optional proxy)
- `src/processors/llm.ts` — OpenRouter integration for recipe extraction and refinement
- `src/processors/schema-org.ts` — Fast path: parses schema.org/Recipe JSON-LD
- `src/processors/whisper.ts` — Audio transcription via whisper-cpp CLI (optional)
- `src/obsidian.ts` — Writes Markdown recipe notes into the local Obsidian vault
- `src/types.ts` — Core types and Zod schemas (RecipeData, ContentBundle, SchemaOrgRecipe)

**Extraction paths** (tried in order):
1. schema.org/Recipe JSON-LD (web only, fastest)
2. LLM text extraction from subtitles or page text
3. Audio transcription (whisper-cpp) → LLM extraction
4. Vision model on images (fallback)

**Frontend:** Single-page vanilla JS app (`public/index.html`) with Tailwind CSS CDN, no build step.

**Docker:** `Dockerfile` + `docker-compose.yml` run Tailscale (Serve sidecar), Rezepti, and optional Syncthing. Rezepti uses `network_mode: service:tailscale`. Mount `OBSIDIAN_HOST_PATH` at `/vault`.

**Share app:** Separate package in `share/` deployed on another LXC (public HTTPS). After each successful extraction, R.O.S.T. auto-publishes to the share app when `SHARE_APP_URL` + `SHARE_API_TOKEN` are set and writes the public URL into the Obsidian note (frontmatter + end section). Manual `POST /api/share` remains available as fallback. Public surface is unguessable `/r/{id}` links only (no gallery).

## External CLI Dependencies

These must be installed on the host (or are provided in the Docker image): `yt-dlp`, `ffmpeg`. Optional: `whisper-cpp`.

Whisper model path: `WHISPER_MODEL_PATH` or `~/.cache/whisper-cpp/models/ggml-large-v3-turbo.bin`

## Configuration

Copy `.env.example` to `.env`. Required: `OPENROUTER_API_KEY`, `TS_AUTHKEY` (for Docker). For local runs also `OBSIDIAN_VAULT_PATH`; for Docker use `OBSIDIAN_HOST_PATH`. Optional `YTDLP_PROXY` for yt-dlp on blocked VPS IPs. Default model: `google/gemini-3.5-flash-lite`. Optional sharing: `SHARE_APP_URL` + `SHARE_API_TOKEN` (same token as `share/.env`).

## Conventions

- ES modules throughout (`.js` extensions in imports for ESM compatibility)
- German for user-facing content and recipe output; English for code
- Zod schema (`RecipeDataSchema` in `types.ts`) validates all recipe output at runtime
- Async/await for all async operations
- No barrel exports; direct module imports
