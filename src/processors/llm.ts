import { config } from "../config.js";
import { type Locale } from "../i18n.js";
import { RecipeDataSchema, type RecipeData } from "../types.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

function buildSystemPrompt(locale: Locale): string {
  if (locale === "de") {
    return `Du bist ein Rezept-Extraktor. Deine Aufgabe:

1. Extrahiere das Rezept aus dem gegebenen Text/Inhalt.
2. Gib ALLES auf Deutsch aus (Rezeptname, Zutaten, Schritte).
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
8. Erfinde KEINE Bild-URLs. Lasse imageUrl weg, wenn keine echte URL im Inhalt steht.

Antworte NUR mit dem JSON-Objekt, kein zusätzlicher Text.`;
  }

  return `You are a recipe extractor. Your tasks:

1. Extract the recipe from the given text/content.
2. Output EVERYTHING in English (recipe name, ingredients, steps).
3. Convert all measurements to metric units:
   - cups → ml (1 cup = 240ml)
   - oz → g (1 oz = 28g)
   - lbs → g (1 lb = 454g)
   - tbsp → tbsp (keep or spell out), tsp → tsp
   - Fahrenheit → Celsius
   - inches → cm
4. Estimate calories per serving (kcal).
5. Choose appropriate English tags (e.g. Pasta, Vegan, Asian, Quick, Dessert).
6. Choose a fitting emoji for the recipe.
7. Set prep duration: "short" (<20min), "medium" (20-60min), "long" (>60min).
8. Do NOT invent image URLs. Omit imageUrl unless a real URL appears in the content.

Reply ONLY with the JSON object, no extra text.`;
}

/** True for http(s) URLs that are not common LLM placeholders. */
function isUsableImageUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === "example.com" || host.endsWith(".example")) return false;
    if (
      /placeholder|placehold\.it|placekitten|dummyimage|via\.placeholder/i.test(
        host + parsed.pathname
      )
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Prefer a real source image (thumbnail/schema) over LLM hallucinations. */
function resolveImageUrl(
  llmUrl: unknown,
  existingImageUrl?: string
): string | undefined {
  if (existingImageUrl && isUsableImageUrl(existingImageUrl)) {
    return existingImageUrl;
  }
  if (isUsableImageUrl(llmUrl)) return llmUrl.trim();
  return undefined;
}

function buildRecipeJsonSchema(locale: Locale) {
  const durationEnum =
    locale === "de"
      ? ["kurz", "mittel", "lang"]
      : ["short", "medium", "long"];

  return {
    name: "recipe",
    strict: false,
    schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        duration: { type: "string", enum: durationEnum },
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
  messages: ChatMessage[],
  locale: Locale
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
      max_tokens: 8192,
      // Gemini 3.x models reason by default; keep it cheap so reasoning
      // tokens don't eat the output budget and truncate the JSON.
      reasoning: { effort: "low", exclude: true },
      response_format: {
        type: "json_schema",
        json_schema: buildRecipeJsonSchema(locale),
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
  locale: Locale = "en",
  existingImageUrl?: string
): Promise<RecipeData> {
  const prompt =
    locale === "de"
      ? `Extrahiere das Rezept aus folgendem Inhalt:\n\n${text.slice(0, 8000)}`
      : `Extract the recipe from the following content:\n\n${text.slice(0, 8000)}`;

  const raw = (await chatCompletion(
    config.openrouter.model,
    [
      { role: "system", content: buildSystemPrompt(locale) },
      { role: "user", content: prompt },
    ],
    locale
  )) as Record<string, unknown>;

  const imageUrl = resolveImageUrl(raw.imageUrl, existingImageUrl);
  if (imageUrl) raw.imageUrl = imageUrl;
  else delete raw.imageUrl;

  return RecipeDataSchema.parse(raw);
}

export async function extractRecipeFromImage(
  imageUrl: string,
  locale: Locale = "en",
  additionalText?: string
): Promise<RecipeData> {
  const prompt =
    locale === "de"
      ? additionalText
        ? `Extrahiere das Rezept aus diesem Bild. Zusätzlicher Kontext:\n${additionalText}`
        : "Extrahiere das Rezept aus diesem Bild."
      : additionalText
        ? `Extract the recipe from this image. Additional context:\n${additionalText}`
        : "Extract the recipe from this image.";

  const raw = (await chatCompletion(
    config.openrouter.visionModel,
    [
      { role: "system", content: buildSystemPrompt(locale) },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageUrl } },
        ],
      },
    ],
    locale
  )) as Record<string, unknown>;

  const resolved = resolveImageUrl(raw.imageUrl, imageUrl);
  if (resolved) raw.imageUrl = resolved;
  else delete raw.imageUrl;

  return RecipeDataSchema.parse(raw);
}

/**
 * Refine a partially extracted recipe (e.g. from schema.org fast path)
 * by translating and converting units via LLM.
 */
export async function refineRecipe(
  partial: Partial<RecipeData>,
  locale: Locale = "en"
): Promise<RecipeData> {
  const prompt =
    locale === "de"
      ? `Übersetze und verfeinere dieses Rezept ins Deutsche. Konvertiere alle Einheiten ins metrische System. Schätze Kalorien. Wähle ein Emoji und Tags.\n\nRezept-Daten:\n${JSON.stringify(partial, null, 2)}`
      : `Translate and refine this recipe into English. Convert all units to metric. Estimate calories. Choose an emoji and tags.\n\nRecipe data:\n${JSON.stringify(partial, null, 2)}`;

  const raw = (await chatCompletion(
    config.openrouter.model,
    [
      { role: "system", content: buildSystemPrompt(locale) },
      { role: "user", content: prompt },
    ],
    locale
  )) as Record<string, unknown>;

  const imageUrl = resolveImageUrl(raw.imageUrl, partial.imageUrl);
  if (imageUrl) raw.imageUrl = imageUrl;
  else delete raw.imageUrl;

  return RecipeDataSchema.parse(raw);
}
