"use client";

import { useState } from "react";
import {
  getLearningConfig,
  setLearningConfig,
  type LearningConfig,
} from "@/lib/learning-config";
import { Surface } from "../ui";

const MAX_INTERVAL_OPTIONS = [14, 30, 60, 90, 180, 365] as const;

export default function FsrsSettingsCard() {
  const [config, setConfig] = useState<LearningConfig>(() => getLearningConfig());
  const [clamping, setClamping] = useState(false);
  const [clampResult, setClampResult] = useState<string | null>(null);

  function patch(updates: Partial<LearningConfig>) {
    const next = setLearningConfig(updates);
    setConfig(next);
  }

  async function handleClampExisting() {
    setClamping(true);
    setClampResult(null);
    try {
      const res = await fetch("/api/flashcards/clamp-intervals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxIntervalDays: config.maxIntervalDays }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as {
        clampedVocab: number;
        clampedKanji: number;
      };
      const total = data.clampedVocab + data.clampedKanji;
      setClampResult(
        total === 0
          ? "No cards exceeded this limit."
          : `Updated ${data.clampedVocab} vocab and ${data.clampedKanji} kanji cards.`
      );
    } catch {
      setClampResult("Could not update cards. Try again.");
    } finally {
      setClamping(false);
    }
  }

  const retentionPct = Math.round(config.desiredRetention * 100);

  return (
    <Surface>
      <h2 className="font-display text-lg font-bold">Spaced repetition (FSRS)</h2>
      <p className="mt-1 text-sm text-muted">
        Controls how often cards come back for review. Applies to every graded
        review — retention, max interval, and how early passes are credited.
      </p>

      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold">Retention target</p>
          <span className="text-sm font-bold text-indigo-ai tabular-nums">{retentionPct}%</span>
        </div>
        <input
          type="range"
          min={70}
          max={98}
          value={retentionPct}
          onChange={(e) => patch({ desiredRetention: Number(e.target.value) / 100 })}
          className="w-full accent-indigo-ai"
        />
        <p className="text-xs text-muted">
          Higher = more reviews and stronger recall. Lower = fewer reviews, more forgetting.
        </p>
      </div>

      <div className="mt-5 space-y-2 border-t-2 border-border pt-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold">Maximum interval</p>
          <span className="text-sm font-bold text-indigo-ai tabular-nums">
            {config.maxIntervalDays} days
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {MAX_INTERVAL_OPTIONS.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => patch({ maxIntervalDays: days })}
              className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                config.maxIntervalDays === days
                  ? "border-indigo-ai bg-indigo-ai text-white"
                  : "border-border bg-card text-fg hover:border-indigo-ai"
              }`}
            >
              {days}d
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-muted">
            Caps how far out FSRS can schedule any card.
          </p>
          <button
            type="button"
            onClick={handleClampExisting}
            disabled={clamping}
            className="rounded-xl border border-border px-3 py-1 text-xs font-bold text-fg hover:border-indigo-ai disabled:opacity-50"
          >
            {clamping ? "Updating..." : `Clamp existing > ${config.maxIntervalDays}d`}
          </button>
        </div>
        {clampResult && (
          <p className="text-xs font-medium text-indigo-ai">{clampResult}</p>
        )}
      </div>

      <p className="mt-4 border-t-2 border-border pt-4 text-xs text-muted">
        Early reviews earn reduced credit but never shorten a card&apos;s interval.
      </p>
    </Surface>
  );
}
