import { config } from "../config.js";
import { RecipeDataSchema, type RecipeData } from "../types.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

const SYSTEM_PROMPT = `Du bist ein Rezept-Extraktor. Deine Aufgabe:

1. Extrahiere das Rezept aus dem gegebenen Text/Inhalt.
2. Übersetze ALLES ins Deutsche (Rezeptname, Zutaten, Schritte).
3. Konvertiere alle Mengenangaben in metrische Einheiten:
   - cups → ml (1 cup = 240ml)
   - oz → g (1 oz = 28g)
   - lbs → g (1 lb = 454g)
   - tbsp → EL, tsp → TL
   - Fahrenheit → Celsius
   - inches → cm
4. Schätze die Kalorien pro Portion (kcal).
5. Wähle passende deutsche Tags (z.B. Pasta, Vegan, Asiatisch, Schnell, Dessert).
6. Wähle ein passendes Emoji für das Rezept.
7. Bestimme die Zubereitungsdauer: "kurz" (<20min), "mittel" (20-60min), "lang" (>60min).

Antworte NUR mit dem JSON-Objekt, kein zusätzlicher Text.`;

function buildRecipeJsonSchema() {
  return {
    name: "recipe",
    strict: false,
    schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        duration: { type: "string", enum: ["kurz", "mittel", "lang"] },
        tags: { type: "array", items: { type: "string" } },
        imageUrl: { type: "string" },
        calories: { type: "number" },
        emoji: { type: "string" },
        servings: { type: "string" },
        ingredients: {
          type: "array",
          items: { type: "string" },
        },
        steps: { type: "array", items: { type: "string" } },
      },
      required: [
        "name",
        "duration",
        "tags",
        "emoji",
        "ingredients",
        "steps",
      ],
      additionalProperties: false,
    },
  };
}

type ChatContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: ChatContent;
}

async function chatCompletion(
  model: string,
  messages: ChatMessage[]
): Promise<unknown> {
  if (!config.openrouter.apiKey) {
    throw new Error(
      "OPENROUTER_API_KEY nicht gesetzt. Bitte in .env konfigurieren."
    );
  }

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openrouter.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/keno303/rezepti",
      "X-Title": "Rezepti",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 4096,
      response_format: {
        type: "json_schema",
        json_schema: buildRecipeJsonSchema(),
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `OpenRouter-Fehler (${response.status}): ${errText.slice(0, 500)}`
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenRouter: Leere Antwort vom Modell");
  }

  return JSON.parse(content);
}

export async function extractRecipeFromText(
  text: string,
  existingImageUrl?: string
): Promise<RecipeData> {
  const prompt = `Extrahiere das Rezept aus folgendem Inhalt:\n\n${text.slice(0, 8000)}`;

  const raw = (await chatCompletion(config.openrouter.model, [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: prompt },
  ])) as Record<string, unknown>;

  if (!raw.imageUrl && existingImageUrl) {
    raw.imageUrl = existingImageUrl;
  }

  return RecipeDataSchema.parse(raw);
}

export async function extractRecipeFromImage(
  imageUrl: string,
  additionalText?: string
): Promise<RecipeData> {
  const prompt = additionalText
    ? `Extrahiere das Rezept aus diesem Bild. Zusätzlicher Kontext:\n${additionalText}`
    : "Extrahiere das Rezept aus diesem Bild.";

  const raw = (await chatCompletion(config.openrouter.visionModel, [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageUrl } },
      ],
    },
  ])) as Record<string, unknown>;

  if (!raw.imageUrl) {
    raw.imageUrl = imageUrl;
  }

  return RecipeDataSchema.parse(raw);
}

/**
 * Refine a partially extracted recipe (e.g. from schema.org fast path)
 * by translating and converting units via LLM.
 */
export async function refineRecipe(
  partial: Partial<RecipeData>
): Promise<RecipeData> {
  const prompt = `Übersetze und verfeinere dieses Rezept ins Deutsche. Konvertiere alle Einheiten ins metrische System. Schätze Kalorien. Wähle ein Emoji und Tags.\n\nRezept-Daten:\n${JSON.stringify(partial, null, 2)}`;

  const raw = (await chatCompletion(config.openrouter.model, [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: prompt },
  ])) as Record<string, unknown>;

  if (!raw.imageUrl && partial.imageUrl) {
    raw.imageUrl = partial.imageUrl;
  }

  return RecipeDataSchema.parse(raw);
}
