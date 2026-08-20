export type Locale = "en" | "de";

export interface ObsidianLabels {
  duration: string;
  tags: string;
  source: string;
  tried: string;
  calories: string;
  photo: string;
  emoji: string;
  share: string;
  shareSection: string;
  ingredients: string;
  instructions: string;
  transcript: string;
  servingsPrefix: string;
  defaultFilename: string;
}

const obsidianLabels: Record<Locale, ObsidianLabels> = {
  en: {
    duration: "Duration",
    tags: "Tags",
    source: "Source",
    tried: "Tried",
    calories: "Calories",
    photo: "Photo",
    emoji: "Emoji",
    share: "share",
    shareSection: "Share",
    ingredients: "Ingredients",
    instructions: "Instructions",
    transcript: "Transcript",
    servingsPrefix: "For",
    defaultFilename: "Recipe",
  },
  de: {
    duration: "Dauer",
    tags: "Tags",
    source: "Quelle",
    tried: "Ausprobiert",
    calories: "Kalorien",
    photo: "Foto",
    emoji: "Emoji",
    share: "share",
    shareSection: "Teilen",
    ingredients: "Zutaten",
    instructions: "Zubereitung",
    transcript: "Transkript",
    servingsPrefix: "Für",
    defaultFilename: "Rezept",
  },
};

const messages: Record<Locale, Record<string, string>> = {
  en: {
    "pipeline.analyzingUrl": "Analyzing URL...",
    "pipeline.detectedAs": "Detected as: {type}",
    "pipeline.fetchingContent": "Fetching content ({type})...",
    "pipeline.contentFetched": "Content fetched.",
    "pipeline.schemaFound": "schema.org recipe found, processing...",
    "pipeline.refiningRecipe": "Translating and converting recipe...",
    "pipeline.recipeExtracted": "Recipe extracted: {name}",
    "pipeline.exportingToObsidian": "Exporting recipe to Obsidian...",
    "pipeline.obsidianNoteCreated": "Obsidian note created!",
    "pipeline.creatingShare": "Creating share link...",
    "pipeline.shareCreated": "Share link created!",
    "pipeline.shareFailed": "Share link could not be created (recipe was still saved).",
    "pipeline.done": "Done!",
    "pipeline.extractingFromText": "Extracting recipe from text...",
    "pipeline.transcribingAudio": "Transcribing audio (Whisper)...",
    "pipeline.transcriptionDone": "Transcription complete.",
    "pipeline.extractingFromTranscript": "Extracting recipe from transcript...",
    "pipeline.analyzingImage": "Analyzing image with vision model...",
    "pipeline.noContentFound":
      "No recipe content found. No text, audio, or images available.",
    "pipeline.unknownError": "Unknown error",
    "api.missingUrl": "Missing url parameter",
  },
  de: {
    "pipeline.analyzingUrl": "URL wird analysiert...",
    "pipeline.detectedAs": "Erkannt als: {type}",
    "pipeline.fetchingContent": "Inhalte werden abgerufen ({type})...",
    "pipeline.contentFetched": "Inhalte abgerufen.",
    "pipeline.schemaFound": "Schema.org-Rezept gefunden, wird verarbeitet...",
    "pipeline.refiningRecipe": "Rezept wird übersetzt und konvertiert...",
    "pipeline.recipeExtracted": "Rezept extrahiert: {name}",
    "pipeline.exportingToObsidian": "Rezept wird nach Obsidian exportiert...",
    "pipeline.obsidianNoteCreated": "Obsidian-Notiz erstellt!",
    "pipeline.creatingShare": "Share-Link wird erstellt...",
    "pipeline.shareCreated": "Share-Link erstellt!",
    "pipeline.shareFailed": "Share-Link konnte nicht erstellt werden (Rezept wurde trotzdem gespeichert).",
    "pipeline.done": "Fertig!",
    "pipeline.extractingFromText": "Rezept wird aus Text extrahiert...",
    "pipeline.transcribingAudio": "Audio wird transkribiert (Whisper)...",
    "pipeline.transcriptionDone": "Transkription abgeschlossen.",
    "pipeline.extractingFromTranscript":
      "Rezept wird aus Transkription extrahiert...",
    "pipeline.analyzingImage": "Bild wird mit Vision-Modell analysiert...",
    "pipeline.noContentFound":
      "Kein Rezept-Inhalt gefunden. Weder Text, Audio noch Bilder verfügbar.",
    "pipeline.unknownError": "Unbekannter Fehler",
    "api.missingUrl": "URL-Parameter fehlt",
  },
};

export function resolveLocale(lang?: string | null): Locale {
  if (!lang) return "en";
  const code = lang.split("-")[0]?.toLowerCase();
  return code === "de" ? "de" : "en";
}

export function t(
  locale: Locale,
  key: string,
  params?: Record<string, string>
): string {
  let text = messages[locale][key] ?? messages.en[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, value);
    }
  }
  return text;
}

export function getObsidianLabels(locale: Locale): ObsidianLabels {
  return obsidianLabels[locale];
}
