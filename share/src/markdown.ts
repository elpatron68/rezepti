import type { RecipeData } from "./types.js";

export function recipeToMarkdown(
  recipe: RecipeData,
  sourceUrl: string,
  locale: "de" | "en"
): string {
  const ingredientsLabel = locale === "de" ? "Zutaten" : "Ingredients";
  const stepsLabel = locale === "de" ? "Zubereitung" : "Instructions";
  const sourceLabel = locale === "de" ? "Quelle" : "Source";
  const servingsLabel = locale === "de" ? "Portionen" : "Servings";

  const lines: string[] = [
    `# ${recipe.emoji} ${recipe.name}`,
    "",
    `**${locale === "de" ? "Dauer" : "Duration"}:** ${recipe.duration}`,
  ];

  if (recipe.calories != null) {
    lines.push(`**kcal:** ${recipe.calories}`);
  }
  if (recipe.servings) {
    lines.push(`**${servingsLabel}:** ${recipe.servings}`);
  }
  if (recipe.tags.length) {
    lines.push(`**Tags:** ${recipe.tags.join(", ")}`);
  }
  lines.push(`**${sourceLabel}:** ${sourceUrl}`, "", `## ${ingredientsLabel}`, "");
  for (const ing of recipe.ingredients) {
    lines.push(`- ${ing}`);
  }
  lines.push("", `## ${stepsLabel}`, "");
  recipe.steps.forEach((step, i) => {
    lines.push(`${i + 1}. ${step}`);
  });
  lines.push("");
  return lines.join("\n");
}

export function recipeToPlainText(
  recipe: RecipeData,
  sourceUrl: string,
  locale: "de" | "en"
): string {
  const ingredientsLabel = locale === "de" ? "Zutaten" : "Ingredients";
  const stepsLabel = locale === "de" ? "Zubereitung" : "Instructions";
  const sourceLabel = locale === "de" ? "Quelle" : "Source";
  const servingsLabel = locale === "de" ? "Portionen" : "Servings";

  const lines: string[] = [
    `${recipe.emoji} ${recipe.name}`,
    "",
    `${locale === "de" ? "Dauer" : "Duration"}: ${recipe.duration}`,
  ];

  if (recipe.calories != null) {
    lines.push(`kcal: ${recipe.calories}`);
  }
  if (recipe.servings) {
    lines.push(`${servingsLabel}: ${recipe.servings}`);
  }
  if (recipe.tags.length) {
    lines.push(`Tags: ${recipe.tags.join(", ")}`);
  }
  lines.push(`${sourceLabel}: ${sourceUrl}`, "", `${ingredientsLabel}:`);
  for (const ing of recipe.ingredients) {
    lines.push(`- ${ing}`);
  }
  lines.push("", `${stepsLabel}:`);
  recipe.steps.forEach((step, i) => {
    lines.push(`${i + 1}. ${step}`);
  });
  lines.push("");
  return lines.join("\n");
}
