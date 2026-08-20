import { config, isShareConfigured } from "./config.js";
import type { Locale } from "./i18n.js";
import type { RecipeData } from "./types.js";

/**
 * Publish a recipe to the share app and return the public URL.
 */
export async function publishRecipeShare(
  recipe: RecipeData,
  sourceUrl: string,
  locale: Locale = "en"
): Promise<string> {
  if (!isShareConfigured()) {
    throw new Error("Sharing is not configured");
  }

  const res = await fetch(`${config.share.appUrl}/api/recipes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.share.apiToken}`,
    },
    body: JSON.stringify({ recipe, sourceUrl, locale }),
  });

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    data = { error: text || "Share app returned non-JSON" };
  }

  if (!res.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Share app error (${res.status})`;
    throw new Error(message);
  }

  const url =
    typeof data === "object" &&
    data !== null &&
    "url" in data &&
    typeof (data as { url: unknown }).url === "string"
      ? (data as { url: string }).url
      : null;

  if (!url) {
    throw new Error("Share app did not return a URL");
  }

  return url;
}
