import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { nanoid } from "nanoid";
import type { CreateRecipeBody, RecipeData, StoredRecipe } from "./types.js";

let db: DatabaseSync | null = null;

export function initStore(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true });
  const dbPath = join(dataDir, "shares.db");
  db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      recipe_json TEXT NOT NULL,
      source_url TEXT NOT NULL,
      locale TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
}

function getDb(): DatabaseSync {
  if (!db) throw new Error("Store not initialized");
  return db;
}

export function createRecipe(body: CreateRecipeBody): StoredRecipe {
  const id = nanoid(21);
  const createdAt = new Date().toISOString();
  const locale = body.locale ?? "de";

  getDb()
    .prepare(
      `INSERT INTO recipes (id, recipe_json, source_url, locale, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(id, JSON.stringify(body.recipe), body.sourceUrl, locale, createdAt);

  return {
    id,
    recipe: body.recipe,
    sourceUrl: body.sourceUrl,
    locale,
    createdAt,
  };
}

export function getRecipe(id: string): StoredRecipe | null {
  const row = getDb()
    .prepare(
      `SELECT id, recipe_json, source_url, locale, created_at
       FROM recipes WHERE id = ?`
    )
    .get(id) as
    | {
        id: string;
        recipe_json: string;
        source_url: string;
        locale: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    recipe: JSON.parse(row.recipe_json) as RecipeData,
    sourceUrl: row.source_url,
    locale: row.locale === "en" ? "en" : "de",
    createdAt: row.created_at,
  };
}
