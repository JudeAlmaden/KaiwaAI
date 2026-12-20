"use client";

import { useEffect, useRef, useState } from "react";
import { formatTokenCount, type GeminiModel } from "@/lib/model-config";

type TierFilter = "all" | GeminiModel["tier"];

const TIER_LABEL: Record<GeminiModel["tier"], string> = {
  lite: "Lite",
  balanced: "Flash",
  pro: "Pro",
};

export default function ModelPickerPopover({
  models,
  value,
  onChange,
  allowDefault = false,
  defaultLabel,
  recommendedTier,
  ariaLabel,
  fullWidth = false,
}: {
  models: GeminiModel[];
  value: string;
  onChange: (id: string) => void;
  allowDefault?: boolean;
  defaultLabel?: string;
  recommendedTier?: GeminiModel["tier"];
  ariaLabel: string;
  fullWidth?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const selected = models.find((m) => m.id === value);
  const baseList =
    tierFilter === "all" ? models : models.filter((m) => m.tier === tierFilter);

  // Float recommended-tier models to the top when viewing "all"
  const ordered = recommendedTier && tierFilter === "all"
    ? [
        ...baseList.filter((m) => m.tier === recommendedTier),
        ...baseList.filter((m) => m.tier !== recommendedTier),
      ]
    : baseList;

  function choose(id: string) {
    onChange(id);
    setOpen(false);
  }

  return (
    <div ref={ref} className={`relative ${fullWidth ? "w-full" : ""}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center justify-between gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left text-xs font-bold outline-none transition-colors hover:border-indigo-ai focus:border-indigo-ai ${
          fullWidth ? "w-full text-sm" : "min-w-[11rem] sm:max-w-[14rem]"
        }`}
      >
        <span className="truncate">
          {value ? (selected?.label ?? value) : "Use default"}
        </span>
        <span className="shrink-0 text-[10px] text-muted">▾</span>
      </button>

      {open && (
        <div
          className={`absolute z-30 mt-1.5 rounded-2xl border-2 border-border bg-card p-1.5 shadow-xl ${
            fullWidth ? "left-0 right-0" : "right-0 w-72 sm:w-80"
          }`}
        >
          {/* Tier filter pills */}
          <div className="flex items-center gap-1 border-b border-border/60 px-2 pb-1.5 pt-1">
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

          <div className="mt-1 max-h-72 overflow-y-auto">
            {allowDefault && (
              <button
                type="button"
                onClick={() => choose("")}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                  !value ? "bg-indigo-ai/10" : "hover:bg-indigo-ai/5"
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    !value ? "bg-indigo-ai" : "bg-border"
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold">Use default</span>
                  {defaultLabel && (
                    <span className="block text-[11px] text-muted">
                      Uses {defaultLabel}
                    </span>
                  )}
                </span>
              </button>
            )}

            {ordered.map((m) => {
              const active = m.id === value;
              const isRec = recommendedTier === m.tier;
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
                      {isRec && (
                        <span className="rounded-full bg-mint/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-mint">
                          recommended
                        </span>
                      )}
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

            {ordered.length === 0 && (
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
