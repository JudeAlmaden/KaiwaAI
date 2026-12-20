"use client";

import { useEffect, useState } from "react";
import {
  AI_ENDPOINTS,
  DEFAULT_MODEL,
  OUTPUT_TOKEN_OPTIONS,
  formatTokenCount,
  getAutoFallback,
  getAutoMemory,
  getDefaultModel,
  getEndpointOverride,
  getMaxOutputTokens,
  hydrateAiSettingsFromServer,
  setAutoFallback,
  setAutoMemory,
  setDefaultModel,
  setEndpointModel,
  setMaxOutputTokens,
  syncAiSettingsToServer,
  type AiEndpoint,
} from "@/lib/model-config";
import { useAvailableModels } from "@/lib/use-available-models";
import { Chip, Toggle, Surface } from "../ui";
import ModelPickerPopover from "./ModelPickerPopover";

export default function ModelCard() {
  const { models, fromCache, loading, error, refresh } = useAvailableModels();
  const [defaultModel, setDefaultModelState] = useState<string>(DEFAULT_MODEL);
  const [overrides, setOverrides] = useState<Partial<Record<AiEndpoint, string>>>({});
  const [tokens, setTokensState] = useState<number>(0);
  const [fallback, setFallbackState] = useState(true);
  const [autoMemory, setAutoMemoryState] = useState(false);

  function loadFromLocal() {
    setDefaultModelState(getDefaultModel());
    const nextOverrides: Partial<Record<AiEndpoint, string>> = {};
    for (const ep of AI_ENDPOINTS) {
      const val = getEndpointOverride(ep.id);
      if (val) nextOverrides[ep.id] = val;
    }
    setOverrides(nextOverrides);
    setTokensState(getMaxOutputTokens());
    setFallbackState(getAutoFallback());
    setAutoMemoryState(getAutoMemory());
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadFromLocal();
    void hydrateAiSettingsFromServer().then((synced) => {
      if (synced) loadFromLocal();
    });
  }, []);

  function chooseDefaultModel(id: string) {
    setDefaultModel(id);
    setDefaultModelState(id);
    void syncAiSettingsToServer();
  }

  function chooseEndpointModel(endpoint: AiEndpoint, id: string) {
    const nextId = id || null;
    setEndpointModel(endpoint, nextId);
    setOverrides((prev) => {
      const copy = { ...prev };
      if (nextId) copy[endpoint] = nextId;
      else delete copy[endpoint];
      return copy;
    });
    void syncAiSettingsToServer();
  }

  function chooseTokens(n: number) {
    setMaxOutputTokens(n);
    setTokensState(n);
    void syncAiSettingsToServer();
  }

  function toggleFallback() {
    const next = !fallback;
    setAutoFallback(next);
    setFallbackState(next);
    void syncAiSettingsToServer();
  }

  function toggleAutoMemory() {
    const next = !autoMemory;
    setAutoMemory(next);
    setAutoMemoryState(next);
    void syncAiSettingsToServer();
  }

  const activeDefault = models.find((m) => m.id === defaultModel);

  return (
    <Surface>
      <h2 className="font-display text-lg font-bold">How Kai teaches</h2>
      <p className="mt-1 text-sm text-muted">
        Choose your default Gemini model and optionally override which model
        each AI feature uses.
      </p>

      {/* 1. Default Model */}
      <div className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="default-model-select" className="text-sm font-bold">
            1. Default model
          </label>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="rounded-full border border-border px-2.5 py-0.5 text-[11px] font-bold text-muted transition-colors hover:border-indigo-ai hover:text-indigo-ai disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "Refresh models"}
          </button>
        </div>
        <p className="mb-2 text-xs text-muted">
          Used for all client AI features unless overridden below.
        </p>

        <ModelPickerPopover
          ariaLabel="Default Gemini model"
          models={models}
          value={defaultModel}
          onChange={chooseDefaultModel}
          recommendedTier="lite"
          fullWidth
        />

        {activeDefault && (
          <div className="mt-1.5 space-y-0.5">
            <p className="text-xs text-muted">{activeDefault.blurb}</p>
            <p className="text-[11px] font-semibold text-indigo-ai/80">
              {[
                activeDefault.tier.toUpperCase(),
                activeDefault.quotaHint,
                formatTokenCount(activeDefault.inputTokenLimit)
                  ? `${formatTokenCount(activeDefault.inputTokenLimit)} in`
                  : null,
                formatTokenCount(activeDefault.outputTokenLimit)
                  ? `${formatTokenCount(activeDefault.outputTokenLimit)} out`
                  : null,
                activeDefault.thinking ? "Thinking" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        )}
        <p className="mt-1 text-[11px] text-muted">
          {error
            ? error
            : fromCache
              ? `${models.length} models loaded from Gemini API`
              : `Using ${models.length} built-in models`}
        </p>
      </div>

      {/* 2. Per-Feature Overrides */}
      <div className="mt-5 border-t-2 border-border pt-4">
        <p className="text-sm font-bold">2. Model by feature</p>
        <p className="mb-3 text-xs text-muted">
          Optional overrides per endpoint. Leave on default to use{" "}
          <span className="font-semibold">
            {activeDefault?.label ?? defaultModel}
          </span>
          .
        </p>

        <div className="flex flex-col gap-2.5">
          {AI_ENDPOINTS.map((ep) => {
            const value = overrides[ep.id] ?? "";
            const chosen = value ? models.find((m) => m.id === value) : null;
            const chosenMeta = chosen
              ? [
                  chosen.tier.toUpperCase(),
                  chosen.quotaHint,
                  formatTokenCount(chosen.inputTokenLimit)
                    ? `${formatTokenCount(chosen.inputTokenLimit)} in`
                    : null,
                  formatTokenCount(chosen.outputTokenLimit)
                    ? `${formatTokenCount(chosen.outputTokenLimit)} out`
                    : null,
                  chosen.thinking ? "Thinking" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : null;

            return (
              <div
                key={ep.id}
                className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card/50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold">{ep.label}</p>
                  <p className="text-[11px] text-muted">{ep.description}</p>
                  <p className="mt-0.5 text-[10px] font-medium text-mint">
                    Tip: {ep.recommendedNote}
                  </p>
                  {chosenMeta && (
                    <p className="mt-0.5 text-[10px] font-semibold text-indigo-ai/80">
                      {chosenMeta}
                    </p>
                  )}
                </div>
                <ModelPickerPopover
                  ariaLabel={`${ep.label} model`}
                  models={models}
                  value={value}
                  onChange={(id) => chooseEndpointModel(ep.id, id)}
                  allowDefault
                  defaultLabel={activeDefault?.label ?? defaultModel}
                  recommendedTier={ep.recommendedTier}
                />
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Synced to your account — server-side group chats also use your Chat /
          Default model (falling back to gemini-2.5-flash).
        </p>
      </div>

      {/* Reply length cap */}
      <div className="mt-5 border-t-2 border-border pt-4">
        <p className="text-sm font-bold">Reply length cap</p>
        <p className="mb-2 text-xs text-muted">
          Max output tokens. Lower = faster and cheaper; higher allows longer
          replies.
        </p>
        <div className="grid grid-cols-4 gap-2">
          {OUTPUT_TOKEN_OPTIONS.map((n) => (
            <Chip
              key={n}
              active={tokens === n}
              onClick={() => chooseTokens(n)}
              className="w-full justify-center"
            >
              {n}
            </Chip>
          ))}
        </div>
      </div>

      <div className="mt-5 flex items-start justify-between gap-4 border-t-2 border-border pt-4">
        <div>
          <p className="text-sm font-bold">Auto-switch models</p>
          <p className="text-xs text-muted">
            If your chosen model is rate-limited or unavailable, Kai
            automatically tries another so the chat keeps working.
          </p>
        </div>
        <Toggle on={fallback} onClick={toggleFallback} />
      </div>

      <div className="mt-5 flex items-start justify-between gap-4 border-t-2 border-border pt-4">
        <div>
          <p className="text-sm font-bold">Auto-save memories</p>
          <p className="text-xs text-muted">
            When on, durable facts an AI notices about you are saved to its
            memory automatically. Off (default): they appear as{" "}
            <span className="font-bold">Remember this?</span> suggestions you
            tap to keep.
          </p>
        </div>
        <Toggle on={autoMemory} onClick={toggleAutoMemory} />
      </div>
    </Surface>
  );
}
