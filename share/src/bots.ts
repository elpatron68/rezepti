import type { Context, Next } from "hono";

/** Known crawler / AI scraper user-agent fragments (case-insensitive). */
const BOT_UA =
  /\b(googlebot|bingbot|slurp|duckduckbot|baiduspider|yandex(bot|images)|sogou|exabot|facebot|facebookexternalhit|ia_archiver|applebot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|gptbot|chatgpt-user|claudebot|anthropic-ai|ccbot|imagesiftbot|omgili|diffbot|amazonbot|meta-externalagent|cohere-ai|perplexitybot|youbot|scrapy)\b/i;

export function isBotUserAgent(ua: string | undefined): boolean {
  if (!ua) return false;
  return BOT_UA.test(ua);
}

export async function blockBots(c: Context, next: Next) {
  const ua = c.req.header("user-agent");
  if (isBotUserAgent(ua)) {
    return c.text("Forbidden", 403);
  }
  await next();
}

export const NOINDEX_HEADER =
  "noindex, nofollow, noarchive, nosnippet, noimageindex";
