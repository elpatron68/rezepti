import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { config, isShareConfigured } from "./config.js";
import { processURL } from "./pipeline.js";
import { ensureVault, isVaultReady } from "./obsidian.js";
import { isSyncthingUiReachable } from "./syncthing.js";
import { resolveLocale, t } from "./i18n.js";
import { RecipeDataSchema, type PipelineEvent } from "./types.js";
import { streamSSE } from "hono/streaming";
import { z } from "zod";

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
    shareEnabled: isShareConfigured(),
  });
});

const ShareBodySchema = z.object({
  recipe: RecipeDataSchema,
  sourceUrl: z.string().url(),
  locale: z.enum(["de", "en"]).optional(),
});

// Proxy: publish recipe to share app (token stays server-side)
app.post("/api/share", async (c) => {
  if (!isShareConfigured()) {
    return c.json({ error: "Sharing is not configured" }, 503);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  const parsed = ShareBodySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      400
    );
  }

  try {
    const res = await fetch(`${config.share.appUrl}/api/recipes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.share.apiToken}`,
      },
      body: JSON.stringify(parsed.data),
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = { error: text || "Share app returned non-JSON" };
    }

    if (!res.ok) {
      const message =
        typeof data === "object" &&
        data !== null &&
        "error" in data &&
        typeof (data as { error: unknown }).error === "string"
          ? (data as { error: string }).error
          : `Share app error (${res.status})`;
      return c.json({ error: message }, 502);
    }

    const url =
      typeof data === "object" &&
      data !== null &&
      "url" in data &&
      typeof (data as { url: unknown }).url === "string"
        ? (data as { url: string }).url
        : null;

    if (!url) {
      return c.json({ error: "Share app did not return a URL" }, 502);
    }

    return c.json({ url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Share request failed";
    return c.json({ error: message }, 502);
  }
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

  checks.share = isShareConfigured();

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
