// Client-side configuration for the Android home-screen flashcard widget.

export type WidgetDeck = "mixed" | "vocab" | "kanji";
export type WidgetTheme = "light" | "dark";

export type WidgetConfig = {
  deck: WidgetDeck;
  includeNew: boolean;
  theme: WidgetTheme;
  showReading: boolean;
};

const STORAGE_KEY = "kaiwa_home_widget_config";

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  deck: "mixed",
  includeNew: true,
  theme: "light",
  showReading: true,
};

// Older builds saved an `emptyBehavior` field (All caught up / Study ahead).
// The widget now always serves a card, so the field is ignored and dropped on
// the next save.
export function getWidgetConfig(): WidgetConfig {
  if (typeof window === "undefined") return DEFAULT_WIDGET_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WIDGET_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WidgetConfig>;
    return {
      deck:
        parsed.deck === "vocab" || parsed.deck === "kanji" || parsed.deck === "mixed"
          ? parsed.deck
          : DEFAULT_WIDGET_CONFIG.deck,
      includeNew:
        typeof parsed.includeNew === "boolean"
          ? parsed.includeNew
          : DEFAULT_WIDGET_CONFIG.includeNew,
      theme:
        parsed.theme === "dark" || parsed.theme === "light"
          ? parsed.theme
          : DEFAULT_WIDGET_CONFIG.theme,
      showReading:
        typeof parsed.showReading === "boolean"
          ? parsed.showReading
          : DEFAULT_WIDGET_CONFIG.showReading,
    };
  } catch {
    return DEFAULT_WIDGET_CONFIG;
  }
}

export function setWidgetConfig(config: WidgetConfig): WidgetConfig {
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }
  return config;
}

// The widget cannot read the web settings, so every push also carries the
// learning values it uses to queue and grade cards like Focus Guard.
export type WidgetNativePayload = WidgetConfig & {
  maxLearningPool: number;
  desiredRetention: number;
};

export function toWidgetNativePayload(
  config: WidgetConfig,
  learning: { maxLearningPool: number; desiredRetention: number }
): WidgetNativePayload {
  return {
    deck: config.deck,
    includeNew: config.includeNew,
    theme: config.theme,
    showReading: config.showReading,
    maxLearningPool: learning.maxLearningPool,
    desiredRetention: learning.desiredRetention,
  };
}

// True when two native payloads carry the same values. Used to skip a native
// call when opening Settings → Mobile changes nothing.
export function isSameWidgetNativePayload(
  previous: WidgetNativePayload | null | undefined,
  next: WidgetNativePayload
): boolean {
  if (!previous) return false;
  return (
    previous.deck === next.deck &&
    previous.includeNew === next.includeNew &&
    previous.theme === next.theme &&
    previous.showReading === next.showReading &&
    previous.maxLearningPool === next.maxLearningPool &&
    previous.desiredRetention === next.desiredRetention
  );
}
