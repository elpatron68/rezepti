import { classifyURL } from "./classifier.js";
import { fetchWeb } from "./fetchers/web.js";
import { fetchYouTube } from "./fetchers/youtube.js";
import { fetchInstagram } from "./fetchers/instagram.js";
import { fetchTikTok } from "./fetchers/tiktok.js";
import { schemaToRecipeData } from "./processors/schema-org.js";
import {
  extractRecipeFromText,
  extractRecipeFromImage,
  refineRecipe,
} from "./processors/llm.js";
import { transcribeAudio } from "./processors/whisper.js";
import { createRecipeNote } from "./obsidian.js";
import { publishRecipeShare } from "./share.js";
import { createTempDir, cleanupTempDir } from "./temp.js";
import { config, isShareConfigured } from "./config.js";
import type {
  ContentBundle,
  PipelineEvent,
  PipelineResult,
  RecipeData,
} from "./types.js";
import { type Locale, t } from "./i18n.js";

type EventCallback = (event: PipelineEvent) => void | Promise<void>;

async function emit(cb: EventCallback, event: PipelineEvent) {
  await cb(event);
}

export async function processURL(
  rawUrl: string,
  onEvent: EventCallback,
  locale: Locale = "en"
): Promise<PipelineResult> {
  const tempDir = createTempDir();

  try {
    // Step 1: Classify URL
    await emit(onEvent, {
      stage: "classifying",
      message: t(locale, "pipeline.analyzingUrl"),
    });
    const classified = classifyURL(rawUrl);
    await emit(onEvent, {
      stage: "classifying",
      message: t(locale, "pipeline.detectedAs", { type: classified.type }),
    });

    // Step 2: Fetch content
    await emit(onEvent, {
      stage: "fetching",
      message: t(locale, "pipeline.fetchingContent", { type: classified.type }),
    });
    let bundle: ContentBundle;

    switch (classified.type) {
      case "youtube":
        bundle = await fetchYouTube(classified.url, tempDir);
        break;
      case "instagram":
        bundle = await fetchInstagram(classified.url, tempDir);
        break;
      case "tiktok":
        bundle = await fetchTikTok(classified.url, tempDir);
        break;
      case "web":
      default:
        bundle = await fetchWeb(classified.url);
        break;
    }

    await emit(onEvent, {
      stage: "fetching",
      message: t(locale, "pipeline.contentFetched"),
    });

    // Step 3: Determine extraction path
    let recipe: RecipeData;
    let transcript: string | undefined;

    // Fast path: schema.org/Recipe available
    if (bundle.schemaRecipe) {
      await emit(onEvent, {
        stage: "extracting",
        message: t(locale, "pipeline.schemaFound"),
      });
      const partial = schemaToRecipeData(bundle.schemaRecipe);
      if (partial && partial.ingredients && partial.ingredients.length > 0) {
        await emit(onEvent, {
          stage: "extracting",
          message: t(locale, "pipeline.refiningRecipe"),
        });
        recipe = await refineRecipe(partial, locale);
      } else {
        const result = await extractFromBundle(bundle, tempDir, onEvent, locale);
        recipe = result.recipe;
        transcript = result.transcript;
      }
    } else {
      const result = await extractFromBundle(bundle, tempDir, onEvent, locale);
      recipe = result.recipe;
      transcript = result.transcript;
    }

    await emit(onEvent, {
      stage: "extracting",
      message: t(locale, "pipeline.recipeExtracted", { name: recipe.name }),
      data: recipe,
    });

    // Step 4: Create share link (if configured), then export to Obsidian
    let shareUrl: string | undefined;
    if (isShareConfigured()) {
      await emit(onEvent, {
        stage: "exporting",
        message: t(locale, "pipeline.creatingShare"),
      });
      try {
        shareUrl = await publishRecipeShare(
          recipe,
          classified.url,
          locale
        );
        await emit(onEvent, {
          stage: "exporting",
          message: t(locale, "pipeline.shareCreated"),
          data: { url: shareUrl },
        });
      } catch (shareErr) {
        const shareMessage =
          shareErr instanceof Error
            ? shareErr.message
            : t(locale, "pipeline.shareFailed");
        await emit(onEvent, {
          stage: "exporting",
          message: t(locale, "pipeline.shareFailed"),
          data: { error: shareMessage },
        });
      }
    }

    let obsidianUrl: string | undefined;
    if (config.obsidian.vaultPath) {
      await emit(onEvent, {
        stage: "exporting",
        message: t(locale, "pipeline.exportingToObsidian"),
      });
      obsidianUrl = await createRecipeNote(
        recipe,
        classified.url,
        locale,
        transcript,
        shareUrl
      );
      await emit(onEvent, {
        stage: "exporting",
        message: t(locale, "pipeline.obsidianNoteCreated"),
        data: { url: obsidianUrl },
      });
    }

    await emit(onEvent, {
      stage: "done",
      message: t(locale, "pipeline.done"),
      data: { recipe, obsidianUrl, shareUrl },
    });

    return { success: true, recipe, obsidianUrl, shareUrl };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : t(locale, "pipeline.unknownError");
    await emit(onEvent, { stage: "error", message });
    return { success: false, error: message };
  } finally {
    cleanupTempDir(tempDir);
  }
}

interface ExtractionResult {
  recipe: RecipeData;
  transcript?: string;
}

async function extractFromBundle(
  bundle: ContentBundle,
  tempDir: string,
  onEvent: EventCallback,
  locale: Locale
): Promise<ExtractionResult> {
  // Priority 1: Use subtitles or text content
  const textContent =
    bundle.subtitles || bundle.textContent || bundle.description || "";

  if (textContent.length > 50) {
    await emit(onEvent, {
      stage: "extracting",
      message: t(locale, "pipeline.extractingFromText"),
    });
    const recipe = await extractRecipeFromText(
      textContent,
      locale,
      bundle.imageUrls[0]
    );
    // Include subtitles as transcript (they came from a video)
    return { recipe, transcript: bundle.subtitles };
  }

  // Priority 2: Transcribe audio if available
  if (bundle.audioPath) {
    await emit(onEvent, {
      stage: "transcribing",
      message: t(locale, "pipeline.transcribingAudio"),
    });
    const transcript = await transcribeAudio(bundle.audioPath, tempDir);
    await emit(onEvent, {
      stage: "transcribing",
      message: t(locale, "pipeline.transcriptionDone"),
    });

    if (transcript.length > 50) {
      await emit(onEvent, {
        stage: "extracting",
        message: t(locale, "pipeline.extractingFromTranscript"),
      });
      const recipe = await extractRecipeFromText(
        transcript,
        locale,
        bundle.imageUrls[0]
      );
      return { recipe, transcript };
    }
  }

  // Priority 3: Vision model for images
  if (bundle.imageUrls.length > 0) {
    const imageUrl = bundle.imageUrls[0];
    await emit(onEvent, {
      stage: "analyzing_image",
      message: t(locale, "pipeline.analyzingImage"),
    });
    const recipe = await extractRecipeFromImage(
      imageUrl,
      locale,
      bundle.description
    );
    return { recipe };
  }

  throw new Error(t(locale, "pipeline.noContentFound"));
}
