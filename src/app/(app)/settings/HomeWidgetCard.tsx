"use client";

import { useState } from "react";
import { Cards, Moon, Sun } from "@phosphor-icons/react";
import {
  getWidgetConfig,
  setWidgetConfig,
  type WidgetConfig,
  type WidgetDeck,
  type WidgetEmptyBehavior,
  type WidgetTheme,
} from "@/lib/widget-config";
import { Surface } from "../ui";

const DECK_OPTIONS: { value: WidgetDeck; label: string }[] = [
  { value: "mixed", label: "Mixed" },
  { value: "vocab", label: "Vocabulary" },
  { value: "kanji", label: "Kanji" },
];

const EMPTY_OPTIONS: { value: WidgetEmptyBehavior; label: string }[] = [
  { value: "caught_up", label: "All caught up" },
  { value: "study_ahead", label: "Study ahead" },
];

const PREVIEW_SAMPLE: Record<WidgetDeck, { front: string; reading: string; meaning: string }> = {
  mixed: { front: "会話", reading: "かいわ", meaning: "conversation" },
  vocab: { front: "約束", reading: "やくそく", meaning: "promise, appointment" },
  kanji: { front: "語", reading: "ゴ・かた.る", meaning: "word, language" },
};

export default function HomeWidgetCard() {
  const [config, setConfig] = useState<WidgetConfig>(() => getWidgetConfig());
  const [previewFlipped, setPreviewFlipped] = useState(false);

  function update(patch: Partial<WidgetConfig>) {
    const next = setWidgetConfig({ ...config, ...patch });
    setConfig(next);
    import("@/plugins/app-blocker/definitions")
      .then(({ AppBlocker }) => AppBlocker.setWidgetConfig?.(next))
      .catch(() => {});
  }

  const sample = PREVIEW_SAMPLE[config.deck];
  const isDark = config.theme === "dark";

  return (
    <Surface>
      <div className="flex items-start gap-3 mb-5">
        <div className="w-10 h-10 rounded-2xl bg-indigo-ai/10 text-indigo-ai flex items-center justify-center shrink-0">
          <Cards size={22} weight="duotone" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-fg">Home Screen Widget</h2>
          <p className="text-sm text-muted mt-0.5">
            Customize what cards appear and how the Android home-screen widget looks.
          </p>
        </div>
      </div>

      {/* Live interactive widget preview */}
      <div className="mb-5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">
            Live Preview
          </span>
          <span className="text-[11px] text-muted">Tap card to flip</span>
        </div>
        <div
          onClick={() => setPreviewFlipped((f) => !f)}
          className={`cursor-pointer select-none rounded-2xl border-2 p-4 transition-all shadow-sm ${
            isDark
              ? "bg-[#18181B] border-[#27272A] text-[#FAFAFA]"
              : "bg-white border-border text-[#111827]"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold opacity-70 mb-2">
            <span>
              KaiwaAI · {DECK_OPTIONS.find((d) => d.value === config.deck)?.label}
            </span>
            <span className="rounded-full bg-indigo-ai/15 text-indigo-ai px-2 py-0.5 text-[10px] font-extrabold">
              4 due · ↻
            </span>
          </div>

          <div className="py-3 text-center">
            <p className="font-jp text-2xl font-bold">{sample.front}</p>
            {previewFlipped && (
              <p className={`mt-1 text-xs ${isDark ? "text-zinc-300" : "text-muted"}`}>
                {config.showReading ? `${sample.reading} — ${sample.meaning}` : sample.meaning}
              </p>
            )}
          </div>

          {!previewFlipped ? (
            <div className="mt-2 rounded-xl bg-indigo-ai py-1.5 text-center text-xs font-bold text-white">
              Tap to reveal
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px] font-bold">
              <span className="rounded-xl bg-rose-500/15 text-rose-500 py-1.5 text-center">
                Again
              </span>
              <span className="rounded-xl bg-amber-500/15 text-amber-500 py-1.5 text-center">
                Hard
              </span>
              <span className="rounded-xl bg-indigo-ai text-white py-1.5 text-center">
                Good
              </span>
              <span className="rounded-xl bg-emerald-500/15 text-emerald-500 py-1.5 text-center">
                Easy
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-muted mb-1.5">Deck</label>
          <div className="grid grid-cols-3 gap-2">
            {DECK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update({ deck: opt.value })}
                className={`px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer ${
                  config.deck === opt.value
                    ? "bg-indigo-ai text-white border-indigo-ai shadow-sm"
                    : "bg-card text-fg border-border hover:border-indigo-ai/60"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-muted mb-1.5">Widget Theme</label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: "light", label: "Light", Icon: Sun },
                { value: "dark", label: "Dark", Icon: Moon },
              ] as { value: WidgetTheme; label: string; Icon: typeof Sun }[]
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => update({ theme: value })}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer ${
                  config.theme === value
                    ? "bg-indigo-ai text-white border-indigo-ai shadow-sm"
                    : "bg-card text-fg border-border hover:border-indigo-ai/60"
                }`}
              >
                <Icon size={15} weight="bold" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div>
            <div className="text-sm font-bold text-fg">Include new cards</div>
            <div className="text-xs text-muted">
              Show unstudied cards alongside due reviews.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.includeNew}
            onClick={() => update({ includeNew: !config.includeNew })}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
              config.includeNew ? "bg-indigo-ai" : "bg-border"
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                config.includeNew ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-fg">Show reading on reveal</div>
            <div className="text-xs text-muted">
              Display kana/hiragana reading alongside the meaning.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.showReading}
            onClick={() => update({ showReading: !config.showReading })}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
              config.showReading ? "bg-indigo-ai" : "bg-border"
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                config.showReading ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div>
          <label className="block text-xs font-bold text-muted mb-1.5">
            When caught up
          </label>
          <div className="grid grid-cols-2 gap-2">
            {EMPTY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => update({ emptyBehavior: opt.value })}
                className={`px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer ${
                  config.emptyBehavior === opt.value
                    ? "bg-indigo-ai text-white border-indigo-ai shadow-sm"
                    : "bg-card text-fg border-border hover:border-indigo-ai/60"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Surface>
  );
}
