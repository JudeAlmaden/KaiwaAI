"use client";

import { useEffect, useRef, useState } from "react";
import { Cards, Moon, Sun } from "@phosphor-icons/react";
import {
  getWidgetConfig,
  isSameWidgetNativePayload,
  setWidgetConfig,
  toWidgetNativePayload,
  type WidgetConfig,
  type WidgetDeck,
  type WidgetNativePayload,
  type WidgetTheme,
} from "@/lib/widget-config";
import { getLearningConfig } from "@/lib/learning-config";
import { Surface } from "../ui";

const DECK_OPTIONS: { value: WidgetDeck; label: string }[] = [
  { value: "mixed", label: "Mixed" },
  { value: "vocab", label: "Vocabulary" },
  { value: "kanji", label: "Kanji" },
];

const PREVIEW_SAMPLE: Record<WidgetDeck, { front: string; reading: string; meaning: string }> = {
  mixed: { front: "会話", reading: "かいわ", meaning: "conversation" },
  vocab: { front: "約束", reading: "やくそく", meaning: "promise, appointment" },
  kanji: { front: "語", reading: "ゴ・かた.る", meaning: "word, language" },
};

export default function HomeWidgetCard() {
  const [config, setConfig] = useState<WidgetConfig>(() => getWidgetConfig());
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const lastPushedRef = useRef<WidgetNativePayload | null>(null);

  // The widget cannot read the web settings, so every push carries the learning
  // values it needs to queue and grade cards the same way Focus Guard does.
  // Skip the native call when the payload is unchanged, so reopening this tab
  // does not trigger an extra widget refetch.
  function pushToNative(next: WidgetConfig) {
    const learning = getLearningConfig();
    const payload = toWidgetNativePayload(next, learning);
    if (isSameWidgetNativePayload(lastPushedRef.current, payload)) return;
    lastPushedRef.current = payload;
    import("@/plugins/app-blocker")
      .then(({ AppBlocker }) => AppBlocker.setWidgetConfig?.(payload))
      .catch(() => {
        // Let the next open try again after a failed bridge call.
        lastPushedRef.current = null;
      });
  }

  function update(patch: Partial<WidgetConfig>) {
    const next = setWidgetConfig({ ...config, ...patch });
    setConfig(next);
    pushToNative(next);
  }

  // A change in Learning settings must reach the widget too, so re-send on open.
  useEffect(() => {
    pushToNative(getWidgetConfig());
  }, []);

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
          className={`cursor-pointer select-none rounded-3xl border-2 p-4 transition-all shadow-sm ${
            isDark
              ? "bg-[#1C1820] border-[#332C3D] text-[#F5F1FA]"
              : "bg-white border-[#EFE7F5] text-[#3A3247]"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold mb-2">
            <span className={isDark ? "text-[#A79FB3]" : "text-[#8B8499]"}>
              KaiwaAI · {DECK_OPTIONS.find((d) => d.value === config.deck)?.label}
            </span>
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-[#EFE9FF] px-2 py-0.5 text-[10px] font-extrabold text-[#5B3FD6]">
                4 left
              </span>
              <span className={isDark ? "text-[#A79FB3]" : "text-[#8B8499]"}>↻</span>
            </span>
          </div>

          <div className="py-3 text-center">
            <p className="font-jp text-2xl font-bold">{sample.front}</p>
            {previewFlipped && (
              <p className={`mt-1 text-xs ${isDark ? "text-[#C9C1D6]" : "text-[#6B6472]"}`}>
                {config.showReading ? `${sample.reading} — ${sample.meaning}` : sample.meaning}
              </p>
            )}
          </div>

          {!previewFlipped ? (
            <div className="mt-2 rounded-xl border-b-4 border-[#5B3FD6] bg-[#7C5CFF] py-1.5 text-center text-xs font-bold text-white">
              Tap to reveal
            </div>
          ) : (
            <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px] font-bold text-white">
              <span className="rounded-xl border-b-4 border-[#E4507F] bg-[#FF6B9D] py-1.5 text-center">
                Again
              </span>
              <span className="rounded-xl border-b-4 border-[#E09A2B] bg-[#FFB23E] py-1.5 text-center">
                Hard
              </span>
              <span className="rounded-xl border-b-4 border-[#5B3FD6] bg-[#7C5CFF] py-1.5 text-center">
                Good
              </span>
              <span className="rounded-xl border-b-4 border-[#1FA88D] bg-[#2EC4A6] py-1.5 text-center">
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

        <p className="text-xs text-muted">
          The widget always keeps one card ready, even after you finish your due reviews.
        </p>
      </div>
    </Surface>
  );
}
