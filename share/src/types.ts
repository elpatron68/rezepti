import { z } from "zod";

export const RecipeDataSchema = z.object({
  name: z.string(),
  duration: z.enum(["kurz", "mittel", "lang", "short", "medium", "long"]),
  tags: z.array(z.string()),
  imageUrl: z.string().optional(),
  calories: z.number().optional(),
  emoji: z.string(),
  servings: z.string().optional(),
  ingredients: z.array(z.string()),
  steps: z.array(z.string()),
});

export type RecipeData = z.infer<typeof RecipeDataSchema>;

export const CreateRecipeBodySchema = z.object({
  recipe: RecipeDataSchema,
  sourceUrl: z.string().url(),
  locale: z.enum(["de", "en"]).optional(),
});

export type CreateRecipeBody = z.infer<typeof CreateRecipeBodySchema>;

export interface StoredRecipe {
  id: string;
  recipe: RecipeData;
  sourceUrl: string;
  locale: "de" | "en";
  createdAt: string;
}
