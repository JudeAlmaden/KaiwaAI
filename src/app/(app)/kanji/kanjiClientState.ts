import type { FilterMode, FolderSort, KanjiSort, ViewMode } from "./types";

/**
 * Pure state and preference helpers for Kanji Studio, kept free of React so the
 * loading, error and saved-view rules can be unit tested.
 */

export type KanjiLoadStatus = "skeleton" | "refreshing" | "ready" | "error";

/**
 * Decide what the kanji canvas shows.
 * - First load with no data yet: skeleton (never the "no folders" empty state).
 * - Reload after a mutation with data on screen: keep content, show "Updating…".
 * - Failed first load: error state with Retry.
 * - Otherwise: ready.
 */
export function resolveKanjiLoadState(args: {
  loading: boolean;
  hasData: boolean;
  error: string | null;
}): KanjiLoadStatus {
  const { loading, hasData, error } = args;
  if (loading && !hasData) return "skeleton";
  if (loading && hasData) return "refreshing";
  if (error && !hasData) return "error";
  return "ready";
}

export type KanjiViewPrefs = {
  viewMode: ViewMode;
  kanjiSortBy: KanjiSort;
  folderSortBy: FolderSort;
  kanjiFilter: FilterMode;
};

export const DEFAULT_KANJI_VIEW_PREFS: KanjiViewPrefs = {
  viewMode: "folders",
  kanjiSortBy: "heisig",
  folderSortBy: "lesson",
  kanjiFilter: "All",
};

const PREFS_KEY = "kaiwa_kanji_studio_prefs";

const VIEW_MODES: ViewMode[] = ["folders", "all", "coverage"];
const KANJI_SORTS: KanjiSort[] = ["heisig", "strokes", "mastery", "recent"];
const FOLDER_SORTS: FolderSort[] = ["lesson", "count", "completion", "recent"];
const KANJI_FILTERS: FilterMode[] = ["All", "Learning", "Known"];

/** Reads saved prefs from a raw JSON string, falling back field by field. */
export function parseKanjiViewPrefs(raw: string | null): KanjiViewPrefs {
  if (!raw) return DEFAULT_KANJI_VIEW_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<KanjiViewPrefs>;
    return {
      viewMode:
        parsed.viewMode && VIEW_MODES.includes(parsed.viewMode)
          ? parsed.viewMode
          : DEFAULT_KANJI_VIEW_PREFS.viewMode,
      kanjiSortBy:
        parsed.kanjiSortBy && KANJI_SORTS.includes(parsed.kanjiSortBy)
          ? parsed.kanjiSortBy
          : DEFAULT_KANJI_VIEW_PREFS.kanjiSortBy,
      folderSortBy:
        parsed.folderSortBy && FOLDER_SORTS.includes(parsed.folderSortBy)
          ? parsed.folderSortBy
          : DEFAULT_KANJI_VIEW_PREFS.folderSortBy,
      kanjiFilter:
        parsed.kanjiFilter && KANJI_FILTERS.includes(parsed.kanjiFilter)
          ? parsed.kanjiFilter
          : DEFAULT_KANJI_VIEW_PREFS.kanjiFilter,
    };
  } catch {
    return DEFAULT_KANJI_VIEW_PREFS;
  }
}

export function loadKanjiViewPrefs(): KanjiViewPrefs {
  if (typeof window === "undefined") return DEFAULT_KANJI_VIEW_PREFS;
  try {
    return parseKanjiViewPrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return DEFAULT_KANJI_VIEW_PREFS;
  }
}

export function saveKanjiViewPrefs(prefs: KanjiViewPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage unavailable
  }
}
