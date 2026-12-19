"use client";

import { useCallback, useEffect, useState } from "react";
import type { Folder, KanjiCard } from "./types";

/**
 * Owns the kanji library data for the studio: the folder list, the flattened
 * "all my kanji" list, and the fetchers the rest of the screen mutates through.
 * Keeping it here leaves the component responsible for layout and events only.
 */
export function useKanjiLibrary() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [allKanji, setAllKanji] = useState<KanjiCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFolders = useCallback(async () => {
    try {
      const res = await fetch("/api/kanji/groups");
      if (!res.ok) throw new Error(`groups ${res.status}`);
      const data = await res.json();
      setFolders(data.groups || []);
      return true;
    } catch (e) {
      console.error("Failed to load folders:", e);
      return false;
    }
  }, []);

  const loadAllKanji = useCallback(async () => {
    try {
      const res = await fetch("/api/kanji?source=learning&limit=1000&sortBy=heisig");
      if (!res.ok) throw new Error(`kanji ${res.status}`);
      const data = await res.json();
      setAllKanji(data.kanji || []);
      return true;
    } catch (e) {
      console.error("Failed to load all kanji:", e);
      return false;
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [foldersOk, kanjiOk] = await Promise.all([loadFolders(), loadAllKanji()]);
      setError(foldersOk && kanjiOk ? null : "load_failed");
    } finally {
      setLoading(false);
    }
  }, [loadFolders, loadAllKanji]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  return {
    folders,
    setFolders,
    allKanji,
    setAllKanji,
    loading,
    error,
    loadFolders,
    loadAllKanji,
    loadData,
  };
}
