import { describe, it, expect, beforeEach, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});
vi.stubGlobal("window", {});

import {
  DEFAULT_KANJI_VIEW_PREFS,
  loadKanjiViewPrefs,
  parseKanjiViewPrefs,
  resolveKanjiLoadState,
  saveKanjiViewPrefs,
} from "./kanjiClientState";

describe("resolveKanjiLoadState", () => {
  it("shows the skeleton on first load", () => {
    expect(resolveKanjiLoadState({ loading: true, hasData: false, error: null })).toBe(
      "skeleton"
    );
  });

  it("keeps content on screen while refreshing", () => {
    expect(resolveKanjiLoadState({ loading: true, hasData: true, error: null })).toBe(
      "refreshing"
    );
  });

  it("shows the error state when the first load fails", () => {
    expect(resolveKanjiLoadState({ loading: false, hasData: false, error: "boom" })).toBe(
      "error"
    );
  });

  it("keeps stale content when a later refresh fails", () => {
    expect(resolveKanjiLoadState({ loading: false, hasData: true, error: "boom" })).toBe(
      "ready"
    );
  });

  it("is ready with empty data and no error", () => {
    expect(resolveKanjiLoadState({ loading: false, hasData: false, error: null })).toBe(
      "ready"
    );
  });
});

describe("kanji view prefs", () => {
  beforeEach(() => store.clear());

  it("returns defaults for missing or broken JSON", () => {
    expect(parseKanjiViewPrefs(null)).toEqual(DEFAULT_KANJI_VIEW_PREFS);
    expect(parseKanjiViewPrefs("{not json")).toEqual(DEFAULT_KANJI_VIEW_PREFS);
  });

  it("keeps valid fields and falls back on invalid ones", () => {
    const prefs = parseKanjiViewPrefs(
      JSON.stringify({
        viewMode: "all",
        kanjiSortBy: "strokes",
        folderSortBy: "nope",
        kanjiFilter: "Known",
      })
    );
    expect(prefs).toEqual({
      viewMode: "all",
      kanjiSortBy: "strokes",
      folderSortBy: DEFAULT_KANJI_VIEW_PREFS.folderSortBy,
      kanjiFilter: "Known",
    });
  });

  it("saves and loads the view prefs", () => {
    const next = {
      viewMode: "coverage" as const,
      kanjiSortBy: "mastery" as const,
      folderSortBy: "count" as const,
      kanjiFilter: "Learning" as const,
    };
    saveKanjiViewPrefs(next);
    expect(loadKanjiViewPrefs()).toEqual(next);
  });
});
