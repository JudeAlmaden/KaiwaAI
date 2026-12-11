// Client-side configuration for the Android home-screen flashcard widget.

export type WidgetDeck = "mixed" | "vocab" | "kanji";
export type WidgetEmptyBehavior = "caught_up" | "study_ahead";

export type WidgetConfig = {
  deck: WidgetDeck;
  includeNew: boolean;
  emptyBehavior: WidgetEmptyBehavior;
};

const STORAGE_KEY = "kaiwa_home_widget_config";

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  deck: "mixed",
  includeNew: true,
  emptyBehavior: "caught_up",
};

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
      emptyBehavior:
        parsed.emptyBehavior === "study_ahead" || parsed.emptyBehavior === "caught_up"
          ? parsed.emptyBehavior
          : DEFAULT_WIDGET_CONFIG.emptyBehavior,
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
