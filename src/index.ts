import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { config } from "./config.js";
import { processURL } from "./pipeline.js";
import { ensureVault, isVaultReady } from "./obsidian.js";
import { isSyncthingUiReachable } from "./syncthing.js";
import { resolveLocale, t } from "./i18n.js";
import type { PipelineEvent } from "./types.js";
import { streamSSE } from "hono/streaming";

const app = new Hono();

// Static file serving for public/
const MIME_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

app.get("/", (c) => {
  const html = readFileSync(
    join(import.meta.dirname, "..", "public", "index.html"),
    "utf-8"
  );
  return c.html(html);
});

// Design variants
for (const v of ["v1", "v2", "v3", "v4"]) {
  app.get(`/${v}`, (c) => {
    const html = readFileSync(
      join(import.meta.dirname, "..", "public", `${v}.html`),
      "utf-8"
    );
    return c.html(html);
  });
}

app.get("/public/*", (c) => {
  const filePath = c.req.path.replace("/public/", "");
  const fullPath = join(import.meta.dirname, "..", "public", filePath);
  const ext = extname(fullPath);
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  try {
    const content = readFileSync(fullPath);
    return c.body(content, 200, { "Content-Type": contentType });
  } catch {
    return c.text("Not found", 404);
  }
});

// SSE endpoint for recipe processing
app.get("/api/extract", async (c) => {
  const url = c.req.query("url");
  const locale = resolveLocale(c.req.query("lang"));
  if (!url) {
    return c.json({ error: t(locale, "api.missingUrl") }, 400);
  }

  return streamSSE(c, async (stream) => {
    const sendEvent = async (event: PipelineEvent) => {
      // Avoid SSE event name "error" — it collides with EventSource connection errors
      const sseEvent = event.stage === "error" ? "fail" : event.stage;
      await stream.writeSSE({
        event: sseEvent,
        data: JSON.stringify(event),
      });
    };

    // Keep the connection alive during long yt-dlp / LLM calls
    const heartbeat = setInterval(() => {
      void stream.writeSSE({ event: "ping", data: "{}" }).catch(() => {});
    }, 15_000);

    try {
      await processURL(url, sendEvent, locale);
    } finally {
      clearInterval(heartbeat);
    }
  });
});

// Public frontend config (no secrets)
app.get("/api/config", async (c) => {
  const syncthingUi = await isSyncthingUiReachable();
  return c.json({
    syncthingUiPort: syncthingUi ? config.syncthingUiPort : null,
  });
});

// Health check
app.get("/api/health", async (c) => {
  const checks: Record<string, boolean> = {
    server: true,
  };

  // Check OpenRouter
  checks.openrouter = !!config.openrouter.apiKey;

  // Check Obsidian vault
  checks.obsidian = await isVaultReady();

  return c.json(checks);
});

// Start server
const port = config.port;
console.log(`Rezepti läuft auf http://localhost:${port}`);

if (config.obsidian.vaultPath) {
  ensureVault()
    .then((dir) => console.log(`Obsidian-Vault bereit: ${dir}`))
    .catch((e) => console.warn("Obsidian-Warnung:", e.message));
}

serve({ fetch: app.fetch, port });
