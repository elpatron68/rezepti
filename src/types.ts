import { z } from "zod";

// --- URL Classification ---

export type SourceType = "youtube" | "instagram" | "tiktok" | "web";

export interface ClassifiedURL {
  url: string;
  type: SourceType;
}

// --- Content Bundle (output of fetchers) ---

export interface ContentBundle {
  url: string;
  type: SourceType;
  title?: string;
  description?: string;
  textContent?: string;
  subtitles?: string;
  imageUrls: string[];
  audioPath?: string;
  schemaRecipe?: SchemaOrgRecipe | null;
}

// --- schema.org/Recipe (from JSON-LD) ---

export interface SchemaOrgRecipe {
  name: string;
  description?: string;
  image?: string | string[];
  recipeIngredient?: string[];
  recipeInstructions?: (string | { text?: string })[];
  totalTime?: string;
  prepTime?: string;
  cookTime?: string;
  recipeYield?: string;
  recipeCategory?: string[];
  recipeCuisine?: string[];
  nutrition?: { calories?: string };
  author?: string | { name?: string };
}

// --- Recipe Data (LLM output / final structure) ---

export const RecipeDataSchema = z.object({
  name: z.string().describe("Recipe name in the output language"),
  duration: z
    .enum(["kurz", "mittel", "lang", "short", "medium", "long"])
    .describe("Prep time: short/kurz (<20min), medium/mittel (20-60min), long/lang (>60min)"),
  tags: z.array(z.string()).describe("Recipe tags in the output language"),
  imageUrl: z.string().optional().describe("URL zum Rezeptfoto"),
  calories: z.number().optional().describe("Geschätzte kcal pro Portion"),
  emoji: z.string().describe("Ein passendes Emoji für das Rezept"),
  servings: z.string().optional().describe("Anzahl Portionen"),
  ingredients: z
    .array(z.string())
    .describe("Ingredient list in the output language, metric units"),
  steps: z
    .array(z.string())
    .describe("Instructions in the output language, numbered"),
});

export type RecipeData = z.infer<typeof RecipeDataSchema>;

// --- Pipeline ---

export type PipelineStage =
  | "classifying"
  | "fetching"
  | "transcribing"
  | "analyzing_image"
  | "extracting"
  | "exporting"
  | "done"
  | "error";

export interface PipelineEvent {
  stage: PipelineStage;
  message: string;
  data?: unknown;
}

export interface PipelineResult {
  success: boolean;
  recipe?: RecipeData;
  obsidianUrl?: string;
  shareUrl?: string;
  error?: string;
}
