"use client";

import { useCallback, useEffect, useState } from "react";
import { hasAnyKey, keysForRequest } from "./api-keys";
import {
  FALLBACK_MODELS,
  fetchAvailableModels,
  getCachedModelsMeta,
  isModelCacheStale,
  type GeminiModel,
} from "./model-config";

export function useAvailableModels() {
  const [models, setModels] = useState<GeminiModel[]>(FALLBACK_MODELS);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!hasAnyKey()) {
      setError("Add a Gemini API key to fetch live models.");
      return;
    }
    const key = keysForRequest()[0];
    if (!key) return;
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchAvailableModels(key);
      setModels(fresh);
      setUpdatedAt(Date.now());
      setFromCache(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not fetch models.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const meta = getCachedModelsMeta();
      setModels(meta.models);
      setUpdatedAt(meta.updatedAt);
      setFromCache(meta.fromCache);

      if (hasAnyKey() && isModelCacheStale()) {
        void refresh();
      }
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  return { models, updatedAt, fromCache, loading, error, refresh };
}
