(function () {
  const translations = {
    en: {
      pageTitle: "R.O.S.T. — Rezepti-Obsidian-Synchthing-Tailscale",
      wordmark: "Rezepti-Obsidian-Synchthing-Tailscale",
      subtitle:
        "Paste a URL — from YouTube, Instagram, TikTok, or any website — and R.O.S.T. extracts the recipe straight to&nbsp;Obsidian.",
      extract: "Extract",
      supported: "Supported",
      step1: "Paste link",
      step2: "AI extracts",
      step3: "Save to Obsidian",
      progressStarting: "Starting...",
      errorTitle: "Error",
      ingredients: "Ingredients",
      instructions: "Instructions",
      viewInObsidian: "View in Obsidian →",
      share: "Share",
      shareCopyLink: "Copy share link",
      shareCopied: "Share link copied",
      shareCreated: "Share link created",
      shareCopyManual: "Link created — copy it manually below",
      shareFailed: "Sharing failed",
      syncthingLink: "Syncthing",
      connectionLost: "Lost connection to server.",
      unknownError: "Unknown error",
      servings: "{count} servings",
      stage: {
        classifying: "Analysis",
        fetching: "Fetching",
        transcribing: "Transcription",
        analyzing_image: "Image analysis",
        extracting: "Extraction",
        exporting: "Export",
        done: "Done",
        error: "Error",
      },
    },
    de: {
      pageTitle: "R.O.S.T. — Rezepti-Obsidian-Synchthing-Tailscale",
      wordmark: "Rezepti-Obsidian-Synchthing-Tailscale",
      subtitle:
        "Füge eine URL ein — von YouTube, Instagram, TikTok oder jeder Webseite — und R.O.S.T. extrahiert das Rezept direkt nach&nbsp;Obsidian.",
      extract: "Extrahieren",
      supported: "Unterstützt",
      step1: "Link einfügen",
      step2: "KI extrahiert",
      step3: "In Obsidian speichern",
      progressStarting: "Starte...",
      errorTitle: "Fehler",
      ingredients: "Zutaten",
      instructions: "Zubereitung",
      viewInObsidian: "In Obsidian ansehen →",
      share: "Teilen",
      shareCopyLink: "Share-Link kopieren",
      shareCopied: "Share-Link kopiert",
      shareCreated: "Share-Link erstellt",
      shareCopyManual: "Link erstellt — bitte unten manuell kopieren",
      shareFailed: "Teilen fehlgeschlagen",
      syncthingLink: "Syncthing",
      connectionLost: "Verbindung zum Server verloren.",
      unknownError: "Unbekannter Fehler",
      servings: "{count} Portionen",
      stage: {
        classifying: "Analyse",
        fetching: "Abrufen",
        transcribing: "Transkription",
        analyzing_image: "Bildanalyse",
        extracting: "Extraktion",
        exporting: "Export",
        done: "Fertig",
        error: "Fehler",
      },
    },
  };

  const supported = ["en", "de"];

  function resolveLocale() {
    const preferred = navigator.languages?.length
      ? navigator.languages
      : [navigator.language || "en"];
    for (const lang of preferred) {
      const code = lang.split("-")[0].toLowerCase();
      if (supported.includes(code)) return code;
    }
    return "en";
  }

  const locale = resolveLocale();

  function get(key) {
    const parts = key.split(".");
    let value = translations[locale];
    for (const part of parts) {
      value = value?.[part];
    }
    if (value === undefined) {
      value = translations.en;
      for (const part of parts) {
        value = value?.[part];
      }
    }
    return value ?? key;
  }

  function t(key, params) {
    let text = get(key);
    if (params) {
      for (const [name, val] of Object.entries(params)) {
        text = text.replaceAll(`{${name}}`, String(val));
      }
    }
    return text;
  }

  function applyPage() {
    document.documentElement.lang = locale;

    const title = t("pageTitle");
    document.title = title;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });

    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      el.innerHTML = t(el.dataset.i18nHtml);
    });
  }

  window.i18n = { locale, t, applyPage };
  applyPage();
})();
