import "dotenv/config";

const openrouterModel =
  process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash";

export const config = {
  obsidian: {
    vaultPath: process.env.OBSIDIAN_VAULT_PATH || "",
    recipesFolder: process.env.OBSIDIAN_RECIPES_FOLDER || "Rezepte",
  },
  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY || "",
    model: openrouterModel,
    visionModel: process.env.OPENROUTER_VISION_MODEL || openrouterModel,
  },
  ytdlp: {
    /** http(s):// or socks5:// proxy for yt-dlp (YouTube/Instagram/TikTok) */
    proxy: process.env.YTDLP_PROXY || "",
  },
  port: parseInt(process.env.PORT || "3000", 10),
} as const;
