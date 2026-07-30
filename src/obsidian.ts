import { access, mkdir, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import type { RecipeData } from "./types.js";

/**
 * Ensure the vault and recipes folder exist and are writable.
 */
export async function ensureVault(): Promise<string> {
  if (!config.obsidian.vaultPath) {
    throw new Error(
      "OBSIDIAN_VAULT_PATH nicht gesetzt. Bitte in .env konfigurieren."
    );
  }

  const recipesDir = join(
    config.obsidian.vaultPath,
    config.obsidian.recipesFolder
  );

  await mkdir(recipesDir, { recursive: true });

  try {
    await access(recipesDir, constants.W_OK);
  } catch {
    throw new Error(
      `Obsidian-Rezeptordner nicht beschreibbar: ${recipesDir}`
    );
  }

  return recipesDir;
}

/**
 * Check whether the vault path is configured and writable.
 */
export async function isVaultReady(): Promise<boolean> {
  if (!config.obsidian.vaultPath) return false;
  try {
    await ensureVault();
    return true;
  } catch {
    return false;
  }
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);

  return cleaned || "Rezept";
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function yamlEscape(value: string): string {
  if (/[:#\[\]{},&*?|>!%@`'"]/.test(value) || /^\s|\s$/.test(value)) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return value;
}

function buildMarkdown(
  recipe: RecipeData,
  sourceUrl: string,
  transcript?: string
): string {
  const lines: string[] = ["---"];

  lines.push(`Dauer: ${recipe.duration}`);

  const tags = recipe.tags.filter((t) => t && t.trim() !== "");
  if (tags.length > 0) {
    lines.push(`Tags: [${tags.map((t) => yamlEscape(t.trim())).join(", ")}]`);
  } else {
    lines.push("Tags: []");
  }

  lines.push(`Quelle: ${yamlEscape(sourceUrl)}`);
  lines.push("Ausprobiert: false");

  if (recipe.calories != null) {
    lines.push(`Kalorien: ${recipe.calories}`);
  }
  if (recipe.imageUrl) {
    lines.push(`Foto: ${yamlEscape(recipe.imageUrl)}`);
  }
  if (recipe.emoji) {
    lines.push(`Emoji: ${yamlEscape(recipe.emoji)}`);
  }

  lines.push("---", "");
  lines.push(`# ${recipe.emoji ? `${recipe.emoji} ` : ""}${recipe.name}`, "");

  if (recipe.imageUrl) {
    lines.push(`![${recipe.name}](${recipe.imageUrl})`, "");
  }

  lines.push("## Zutaten", "");
  if (recipe.servings) {
    lines.push(`*Für ${recipe.servings}*`, "");
  }
  for (const ingredient of recipe.ingredients) {
    lines.push(`- ${ingredient}`);
  }
  lines.push("");

  lines.push("## Zubereitung", "");
  recipe.steps.forEach((step, i) => {
    lines.push(`${i + 1}. ${step}`);
  });
  lines.push("");

  if (transcript?.trim()) {
    lines.push("## Transkript", "");
    for (const para of transcript.trim().split(/\n+/)) {
      lines.push(`> ${para}`, "");
    }
  }

  return lines.join("\n");
}

/**
 * Create a recipe note in the Obsidian vault.
 * Returns an obsidian:// URL to open the note.
 */
export async function createRecipeNote(
  recipe: RecipeData,
  sourceUrl: string,
  transcript?: string
): Promise<string> {
  const recipesDir = await ensureVault();
  const baseName = sanitizeFilename(recipe.name);
  let filePath = join(recipesDir, `${baseName}.md`);

  try {
    await access(filePath, constants.F_OK);
    // Collision: append timestamp
    filePath = join(
      recipesDir,
      `${baseName}-${formatTimestamp(new Date())}.md`
    );
  } catch {
    // File does not exist — use base name
  }

  const markdown = buildMarkdown(recipe, sourceUrl, transcript);
  await writeFile(filePath, markdown, "utf-8");

  return `obsidian://open?path=${encodeURIComponent(filePath)}`;
}
