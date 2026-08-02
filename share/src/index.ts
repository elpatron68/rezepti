import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { requireApiToken } from "./auth.js";
import { blockBots, NOINDEX_HEADER } from "./bots.js";
import { config } from "./config.js";
import { recipeToMarkdown } from "./markdown.js";
import { publicRecipeUrl, renderRecipePage } from "./render.js";
import { createRecipe, getRecipe, initStore } from "./store.js";
import { CreateRecipeBodySchema } from "./types.js";

initStore(config.dataDir);

const app = new Hono();

app.use("*", async (c, next) => {
  c.header("X-Robots-Tag", NOINDEX_HEADER);
  await next();
});

app.use("*", blockBots);

app.get("/robots.txt", (c) =>
  c.text("User-agent: *\nDisallow: /\n", 200, {
    "Content-Type": "text/plain; charset=utf-8",
  })
);

app.get("/", (c) =>
  c.html(
    `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="robots" content="${NOINDEX_HEADER}"><title>R.O.S.T. Share</title></head><body><p>R.O.S.T. Share — Rezepte nur über direkten Link.</p></body></html>`,
    200
  )
);

app.get("/api/health", (c) => c.json({ server: true }));

app.post("/api/recipes", requireApiToken, async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  const parsed = CreateRecipeBodySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      400
    );
  }

  const stored = createRecipe(parsed.data);
  const url = publicRecipeUrl(stored.id);
  return c.json({ id: stored.id, url }, 201);
});

function parseRecipeId(raw: string): { id: string; markdown: boolean } | null {
  const markdown = raw.toLowerCase().endsWith(".md");
  const id = markdown ? raw.slice(0, -3) : raw;
  if (!/^[A-Za-z0-9_-]{10,32}$/.test(id)) return null;
  return { id, markdown };
}

app.get("/r/:id", (c) => {
  const parsed = parseRecipeId(c.req.param("id"));
  if (!parsed) {
    return c.text("Not found", 404);
  }

  const stored = getRecipe(parsed.id);
  if (!stored) {
    return c.text("Not found", 404);
  }

  if (parsed.markdown) {
    const md = recipeToMarkdown(
      stored.recipe,
      stored.sourceUrl,
      stored.locale
    );
    return c.text(md, 200, {
      "Content-Type": "text/markdown; charset=utf-8",
    });
  }

  return c.html(renderRecipePage(stored));
});

const port = config.port;
console.log(`Share-App läuft auf http://localhost:${port}`);
console.log(`Öffentliche Basis-URL: ${config.publicBaseUrl}`);

serve({ fetch: app.fetch, port });
