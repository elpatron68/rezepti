import "dotenv/config";

const openrouterModel =
  process.env.OPENROUTER_MODEL || "google/gemini-3.5-flash-lite";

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
  /** Host port of the Syncthing Web-UI (same as Docker SYNCTHING_UI_PORT) */
  syncthingUiPort: parseInt(process.env.SYNCTHING_UI_PORT || "8384", 10),
  /** Internal URL of the share app (other LXC); sharing enabled when URL + token set */
  share: {
    appUrl: (process.env.SHARE_APP_URL || "").replace(/\/$/, ""),
    apiToken: process.env.SHARE_API_TOKEN || "",
  },
  port: parseInt(process.env.PORT || "3000", 10),
} as const;

export function isShareConfigured(): boolean {
  return Boolean(config.share.appUrl && config.share.apiToken);
}
