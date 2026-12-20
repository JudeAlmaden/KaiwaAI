"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatTokenCount,
  getEndpointModel,
  hydrateAiSettingsFromServer,
  setEndpointModel,
  syncAiSettingsToServer,
  type GeminiModel,
} from "@/lib/model-config";
import { useAvailableModels } from "@/lib/use-available-models";

type TierFilter = "all" | GeminiModel["tier"];

const TIER_LABEL: Record<GeminiModel["tier"], string> = {
  lite: "Lite",
  balanced: "Flash",
  pro: "Pro",
};

export default function ModelSwitcher() {
  const { models, loading, refresh } = useAvailableModels();
  const [open, setOpen] = useState(false);
  const [model, setModelState] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModelState(getEndpointModel("chat"));
    void hydrateAiSettingsFromServer().then((synced) => {
      if (synced) setModelState(getEndpointModel("chat"));
    });
  }, []);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const current = models.find((m) => m.id === model);
  const filtered =
    tierFilter === "all" ? models : models.filter((m) => m.tier === tierFilter);

  function choose(id: string) {
    setEndpointModel("chat", id);
    setModelState(id);
    setOpen(false);
    void syncAiSettingsToServer();
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded-full border-2 border-border bg-card px-2.5 py-1 text-xs font-bold text-muted transition-colors hover:border-indigo-ai hover:text-indigo-ai sm:px-3 sm:py-1.5"
      >
        <span className="hidden sm:inline">{current?.label ?? "Model"}</span>
        <span className="inline text-[11px] sm:hidden">
          {current?.label ? current.label.replace("Gemini ", "") : "Model"}
        </span>
        <span className="text-[10px]">▾</span>
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border-2 border-border bg-card p-1.5 shadow-xl">
          {/* Tier / capability filter + refresh */}
          <div className="flex items-center justify-between gap-1 border-b border-border/60 px-2 pb-1.5 pt-1">
            <div className="flex items-center gap-1">
              {(["all", "lite", "balanced", "pro"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition-colors ${
                    tierFilter === t
                      ? "bg-indigo-ai text-white"
                      : "text-muted hover:bg-indigo-ai/10 hover:text-foreground"
                  }`}
                >
                  {t === "all" ? "All" : TIER_LABEL[t]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="text-[10px] font-bold text-muted hover:text-indigo-ai disabled:opacity-50"
              title="Refresh models from Gemini API"
            >
              {loading ? "…" : "↻"}
            </button>
          </div>

          <div className="mt-1 max-h-80 overflow-y-auto">
            {filtered.map((m) => {
              const active = m.id === model;
              const inTok = formatTokenCount(m.inputTokenLimit);
              const outTok = formatTokenCount(m.outputTokenLimit);
              const metaParts = [
                m.quotaHint,
                inTok ? `${inTok} in` : null,
                outTok ? `${outTok} out` : null,
                m.thinking ? "Thinking" : null,
              ].filter(Boolean);

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => choose(m.id)}
                  className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active ? "bg-indigo-ai/10" : "hover:bg-indigo-ai/5"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      active ? "bg-indigo-ai" : "bg-border"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1">
                      <span className="text-xs font-bold">{m.label}</span>
                      <span className="rounded-full bg-border/60 px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted">
                        {TIER_LABEL[m.tier]}
                      </span>
                      {m.preview && (
                        <span className="rounded-full bg-sakura/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sakura">
                          preview
                        </span>
                      )}
                    </span>
                    {metaParts.length > 0 && (
                      <span className="mt-0.5 block text-[10px] font-semibold text-indigo-ai/80">
                        {metaParts.join(" · ")}
                      </span>
                    )}
                    <span className="block text-[11px] leading-snug text-muted">
                      {m.blurb}
                    </span>
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-muted">
                No {TIER_LABEL[tierFilter as GeminiModel["tier"]]} models found.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
