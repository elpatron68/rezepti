# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Rezepti is a TypeScript web service that extracts recipes from URLs (YouTube, Instagram, TikTok, web pages) and exports them as Markdown notes to a local Obsidian vault. Recipes are processed and output in German. It uses local Ollama LLM models for extraction/translation, with fallback paths through schema.org parsing, audio transcription, and vision models. No Obsidian Sync or API is required; vault sync is external (e.g. Syncthing).

## Commands

- `npm run dev` — Start dev server with hot reload (tsx watch)
- `npm start` — Start production server
- `npx tsc` — Type-check (noEmit, strict mode)

No test suite exists.

## Architecture

**Request flow:** HTTP request → Pipeline → Classifier → Fetcher → Processor → Obsidian export

The server (`src/index.ts`) exposes `GET /api/extract?url=...` which streams progress via SSE.

**Pipeline stages** (SSE events): classifying → fetching → transcribing → analyzing_image → extracting → exporting → done/error

**Key modules:**
- `src/pipeline.ts` — Orchestrator that routes through the extraction workflow
- `src/classifier.ts` — Determines URL source type (youtube/instagram/tiktok/web)
- `src/fetchers/` — Source-specific content downloaders (web.ts uses cheerio; others use yt-dlp)
- `src/processors/llm.ts` — Ollama integration for recipe extraction and refinement
- `src/processors/schema-org.ts` — Fast path: parses schema.org/Recipe JSON-LD
- `src/processors/whisper.ts` — Audio transcription via whisper-cpp CLI
- `src/obsidian.ts` — Writes Markdown recipe notes into the local Obsidian vault
- `src/types.ts` — Core types and Zod schemas (RecipeData, ContentBundle, SchemaOrgRecipe)

**Extraction paths** (tried in order):
1. schema.org/Recipe JSON-LD (web only, fastest)
2. LLM text extraction from subtitles or page text
3. Audio transcription (whisper-cpp) → LLM extraction
4. Vision model on images (fallback)

**Frontend:** Single-page vanilla JS app (`public/index.html`) with Tailwind CSS CDN, no build step.

## External CLI Dependencies

These must be installed on the host: `yt-dlp`, `ffmpeg`, `whisper-cpp`, `ollama`

Whisper model path: `~/.cache/whisper-cpp/models/ggml-large-v3-turbo.bin`

## Configuration

Copy `.env.example` to `.env`. Required: `OBSIDIAN_VAULT_PATH` (optional `OBSIDIAN_RECIPES_FOLDER`, default `Rezepte`), Ollama running locally.

## Conventions

- ES modules throughout (`.js` extensions in imports for ESM compatibility)
- German for user-facing content and recipe output; English for code
- Zod schema (`RecipeDataSchema` in `types.ts`) validates all recipe output at runtime
- Async/await for all async operations
- No barrel exports; direct module imports
