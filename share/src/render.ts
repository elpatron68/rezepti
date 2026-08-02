import { readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";
import { escapeAttr, escapeHtml } from "./escape.js";
import { recipeToMarkdown, recipeToPlainText } from "./markdown.js";
import type { StoredRecipe } from "./types.js";

const template = readFileSync(
  join(import.meta.dirname, "..", "public", "recipe.html"),
  "utf-8"
);

function labels(locale: "de" | "en") {
  if (locale === "en") {
    return {
      ingredients: "Ingredients",
      steps: "Instructions",
      source: "Source",
      servings: (n: string) => `${n} servings`,
      copyLink: "Copy link",
      copyMd: "Copy Markdown",
      copyText: "Copy text",
      copiedLink: "Link copied",
      copiedMd: "Markdown copied",
      copiedText: "Text copied",
      copyFailed: "Copy failed",
    };
  }
  return {
    ingredients: "Zutaten",
    steps: "Zubereitung",
    source: "Quelle",
    servings: (n: string) => `${n} Portionen`,
    copyLink: "Link kopieren",
    copyMd: "Markdown kopieren",
    copyText: "Text kopieren",
    copiedLink: "Link kopiert",
    copiedMd: "Markdown kopiert",
    copiedText: "Text kopiert",
    copyFailed: "Kopieren fehlgeschlagen",
  };
}

export function publicRecipeUrl(id: string): string {
  return `${config.publicBaseUrl}/r/${id}`;
}

export function renderRecipePage(stored: StoredRecipe): string {
  const { recipe, locale, sourceUrl, id } = stored;
  const L = labels(locale);
  const url = publicRecipeUrl(id);
  const markdown = recipeToMarkdown(recipe, sourceUrl, locale);
  const plainText = recipeToPlainText(recipe, sourceUrl, locale);

  const metaParts: string[] = [
    `<span class="px-3 py-1 rounded-full text-sm font-medium font-body bg-saffron/20 text-saffron-dark">${escapeHtml(recipe.duration)}</span>`,
  ];
  if (recipe.calories != null) {
    metaParts.push(
      `<span class="px-3 py-1 rounded-full text-sm font-medium font-body bg-green-100/80 text-green-800">${recipe.calories} kcal</span>`
    );
  }
  if (recipe.servings) {
    metaParts.push(
      `<span class="px-3 py-1 rounded-full text-sm font-medium font-body bg-paprika/10 text-paprika-dark">${escapeHtml(L.servings(recipe.servings))}</span>`
    );
  }
  for (const tag of recipe.tags) {
    metaParts.push(
      `<span class="px-3 py-1 rounded-full text-sm font-medium font-body bg-espresso/5 text-warmgray">${escapeHtml(tag)}</span>`
    );
  }

  const ingredients = recipe.ingredients
    .map(
      (ing) =>
        `<li class="flex items-baseline gap-2"><span class="w-1.5 h-1.5 rounded-full bg-paprika/40 flex-shrink-0 mt-2"></span><span>${escapeHtml(ing)}</span></li>`
    )
    .join("");

  const steps = recipe.steps
    .map(
      (step, i) =>
        `<li class="flex gap-3"><span class="w-6 h-6 rounded-full bg-paprika/10 flex items-center justify-center flex-shrink-0 mt-0.5 text-paprika text-xs font-bold font-display">${i + 1}</span><span>${escapeHtml(step)}</span></li>`
    )
    .join("");

  const cover = recipe.imageUrl
    ? `<div class="h-40 sm:h-56 bg-espresso/5 bg-cover bg-center" style="background-image:url(${escapeAttr(recipe.imageUrl)})"></div>`
    : "";

  const payload = {
    url,
    markdown,
    plainText,
    labels: {
      copiedLink: L.copiedLink,
      copiedMd: L.copiedMd,
      copiedText: L.copiedText,
      copyFailed: L.copyFailed,
    },
  };

  return template
    .replaceAll("{{LANG}}", locale)
    .replaceAll("{{TITLE}}", escapeHtml(`${recipe.emoji} ${recipe.name}`))
    .replaceAll("{{COVER}}", cover)
    .replaceAll("{{EMOJI}}", escapeHtml(recipe.emoji))
    .replaceAll("{{NAME}}", escapeHtml(recipe.name))
    .replaceAll("{{META}}", metaParts.join(""))
    .replaceAll("{{INGREDIENTS_LABEL}}", escapeHtml(L.ingredients))
    .replaceAll("{{STEPS_LABEL}}", escapeHtml(L.steps))
    .replaceAll("{{INGREDIENTS}}", ingredients)
    .replaceAll("{{STEPS}}", steps)
    .replaceAll("{{SOURCE_LABEL}}", escapeHtml(L.source))
    .replaceAll("{{SOURCE_URL}}", escapeAttr(sourceUrl))
    .replaceAll("{{COPY_LINK}}", escapeHtml(L.copyLink))
    .replaceAll("{{COPY_MD}}", escapeHtml(L.copyMd))
    .replaceAll("{{COPY_TEXT}}", escapeHtml(L.copyText))
    .replaceAll("{{PAYLOAD_JSON}}", JSON.stringify(payload).replace(/</g, "\\u003c"));
}
