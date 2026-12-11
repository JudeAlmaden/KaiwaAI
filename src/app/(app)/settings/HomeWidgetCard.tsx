"use client";

import { useState } from "react";
import { Cards } from "@phosphor-icons/react";
import {
  getWidgetConfig,
  setWidgetConfig,
  type WidgetConfig,
  type WidgetDeck,
  type WidgetEmptyBehavior,
} from "@/lib/widget-config";

const DECK_OPTIONS: { value: WidgetDeck; label: string }[] = [
  { value: "mixed", label: "Mixed" },
  { value: "vocab", label: "Vocabulary" },
  { value: "kanji", label: "Kanji" },
];

const EMPTY_OPTIONS: { value: WidgetEmptyBehavior; label: string }[] = [
  { value: "caught_up", label: "All caught up" },
  { value: "study_ahead", label: "Study ahead" },
];

export default function HomeWidgetCard() {
  const [config, setConfig] = useState<WidgetConfig>(() => getWidgetConfig());

  function update(patch: Partial<WidgetConfig>) {
    const next = setWidgetConfig({ ...config, ...patch });
    setConfig(next);
    // Best-effort sync to Android SharedPreferences when running in Capacitor
    import("@/plugins/app-blocker/definitions")
      .then(({ AppBlocker }) => AppBlocker.setWidgetConfig?.(next))
      .catch(() => {});
  }

  return (
    <div className="bg-[var(--bg-card)] rounded-2xl border border-[var(--border)] p-5 shadow-sm">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-[var(--accent-light)] text-[var(--accent)] flex items-center justify-center shrink-0">
          <Cards size={20} weight="duotone" />
        </div>
        <div>
          <h3 className="font-semibold text-[var(--text)]">Home Screen Widget</h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Choose what cards appear on your Android home-screen flashcard widget.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Deck
          </label>
          <div className="grid grid-cols-3 gap-2">
            {DECK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update({ deck: opt.value })}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition ${
                  config.deck === opt.value
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-[var(--text)]">Include new cards</div>
            <div className="text-xs text-[var(--text-muted)]">
              Show unstudied cards alongside due reviews.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.includeNew}
            onClick={() => update({ includeNew: !config.includeNew })}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
              config.includeNew ? "bg-[var(--accent)]" : "bg-[var(--border)]"
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                config.includeNew ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            When caught up
          </label>
          <div className="grid grid-cols-2 gap-2">
            {EMPTY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update({ emptyBehavior: opt.value })}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition ${
                  config.emptyBehavior === opt.value
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text)] border-[var(--border)] hover:border-[var(--accent)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
