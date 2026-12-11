"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowClockwise,
  SmileySad,
  CheckCircle,
  Smiley,
  Lightbulb,
} from "@phosphor-icons/react";
import { formLabel } from "@/lib/form-label";
import { getLearningConfig } from "@/lib/learning-config";
import { previewCardIntervals } from "@/lib/fsrs/preview-intervals";
import { gradeFromRecallMs, gradeName } from "@/lib/fsrs/recall-grade";
import Furigana from "./Furigana";
import { CardExtras, ConjugationBadge, SpeakerButton } from "./ReviewCardParts";
import type { Card } from "./card-types";
export type { Card } from "./card-types";
import KanjiBreakdown from "../chat/KanjiBreakdown";

export const GRADES = [
  { grade: 0, label: "Again", key: "1", color: "bg-sakura text-white border-b-4 border-sakura/80", icon: ArrowClockwise },
  { grade: 1, label: "Hard", key: "2", color: "bg-amber-500 text-white border-b-4 border-amber-600", icon: SmileySad },
  { grade: 2, label: "Good", key: "3", color: "bg-indigo-ai text-white border-b-4 border-indigo-deep", icon: CheckCircle },
  { grade: 3, label: "Easy", key: "4", color: "bg-emerald-500 text-white border-b-4 border-emerald-600", icon: Smiley },
];

/** After Again, the card requeues in-session as a relearn: Good + Easy off. */
export const RELEARN_DISABLED_GRADES = [2, 3] as const;

export function disabledGradesForRelearn(alreadyAttemptedThisSession: boolean): number[] {
  return alreadyAttemptedThisSession ? [...RELEARN_DISABLED_GRADES] : [];
}

export interface ReviewCardProps {
  card: Card & { _dir?: "jp-to-en" | "en-to-jp" };
  reviewType?: "vocabulary" | "kanji" | "mixed";
  flipped: boolean;
  onFlip: () => void;
  onGrade: (grade: number) => void;
  showHint?: boolean;
  generatingMnemonic?: boolean;
  onToggleHint?: () => void;
  onGenerateMnemonic?: (isRegenerate: boolean) => void;
  showFurigana?: boolean;
  disabledGrades?: number[];
}

export default function ReviewCard({
  card,
  reviewType = "vocabulary",
  flipped,
  onFlip,
  onGrade,
  showHint = false,
  generatingMnemonic = false,
  onToggleHint,
  onGenerateMnemonic,
  showFurigana = true,
  disabledGrades = [],
}: ReviewCardProps) {
  const cardType = card.type || reviewType;
  const isVocab = cardType === "vocabulary";
  const isJpToEn = card._dir ? card._dir === "jp-to-en" : true;
  const [recallState, setRecallState] = useState<{ cardId: string; ms: number } | null>(null);
  const shownAtRef = useRef<number>(0);
  const pausedAtRef = useRef<number | null>(null);
  const pausedTotalRef = useRef<number>(0);
  const wasFlippedRef = useRef<boolean>(false);

  // Start/reset recall timer only when a new card appears (flipping back never resets it).
  useEffect(() => {
    shownAtRef.current = Date.now();
    pausedAtRef.current = null;
    pausedTotalRef.current = 0;
    wasFlippedRef.current = false;
  }, [card.id]);

  // Freeze recall time on the first flip of this card.
  useEffect(() => {
    if (flipped && !wasFlippedRef.current) {
      wasFlippedRef.current = true;
      const now = Date.now();
      const extraPause = pausedAtRef.current ? now - pausedAtRef.current : 0;
      const elapsed = Math.max(0, now - shownAtRef.current - pausedTotalRef.current - extraPause);
      setRecallState({ cardId: card.id, ms: elapsed });
    }
  }, [card.id, flipped]);

  const recallMs = recallState?.cardId === card.id ? recallState.ms : null;

  // Pause timer if the tab/app goes into the background before flipping.
  useEffect(() => {
    const onVisibility = () => {
      if (flipped) return;
      if (document.hidden) {
        if (pausedAtRef.current === null) pausedAtRef.current = Date.now();
      } else if (pausedAtRef.current !== null) {
        pausedTotalRef.current += Date.now() - pausedAtRef.current;
        pausedAtRef.current = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [flipped]);

  const intervalPreviews = useMemo(() => {
    const cfg = getLearningConfig();
    return previewCardIntervals(card, {
      desiredRetention: cfg.desiredRetention,
      maxIntervalDays: cfg.maxIntervalDays,
    });
  }, [card]);

  const effectiveElapsedMs = recallMs ?? 6000;
  const autoGrade = gradeFromRecallMs({
    elapsedMs: effectiveElapsedMs,
    direction: card._dir,
    usedHint: showHint,
    disabledGrades,
  });
  const autoMeta = GRADES.find((g) => g.grade === autoGrade) ?? GRADES[2];
  const AutoIcon = autoMeta.icon;

  return (
    <div className="flex flex-col items-center justify-center gap-6 w-full max-w-md">
      <div className="card-perspective w-full" style={{ height: "clamp(340px, 46vh, 460px)" }}>
        <div
          onClick={onFlip}
          className={`card-inner cursor-pointer ${flipped ? "is-flipped" : ""}`}
        >
          {/* ── FRONT ─────────────────────────────────────────────────── */}
          <div className="card-front select-none">
            <div className="card-front-scroll">
            {isVocab ? (
              isJpToEn ? (
                // Task 1: Vocab JP→EN front = JP word w/ furigana + speaker
                <>
                  <SpeakerButton text={card.word || ""} />
                  <span className="font-bold font-jp text-5xl">
                    {card.word && card.reading && showFurigana ? (
                      <Furigana word={card.word} reading={card.reading} className="text-5xl" />
                    ) : (
                      card.word
                    )}
                  </span>
                  {formLabel(card.formType) && (
                    <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-indigo-ai font-display">
                      {formLabel(card.formType)}
                    </p>
                  )}
                  <p className="mt-5 text-xs text-muted/80">Tap or press Space to flip</p>
                </>
              ) : (
                // Task 2: Vocab EN→JP front = meaning only
                <>
                  <span className="font-bold text-3xl text-foreground text-center leading-snug max-w-[95%]">
                    {card.meaning}
                  </span>
                  {card.partOfSpeech && (
                    <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-indigo-ai font-display">
                      {card.partOfSpeech}
                    </p>
                  )}
                  <p className="mt-5 text-xs text-muted/80">Tap or press Space to flip</p>
                </>
              )
            ) : (
              // Task 3: Kanji front — keep existing (character + radicals + speaker + hint)
              <>
                {isJpToEn ? (
                  <SpeakerButton text={card.character || ""} title="Hear kanji readings" />
                ) : null}
                <span className={`font-bold ${isJpToEn ? "font-jp text-5xl" : "text-3xl"}`}>
                  {isJpToEn ? card.character : (card.customMeaning || card.meanings?.[0])}
                </span>
                {!isJpToEn && card.radicals && card.radicals.length > 0 && (
                  <div className="mt-4 w-full" onClick={(e) => e.stopPropagation()}>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted font-display text-center">
                      Radicals
                    </p>
                    <div className="mt-2 flex flex-wrap justify-center gap-2">
                      {card.radicals.map((radical, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open(
                              `/kanji?search=${encodeURIComponent(radical)}`,
                              "_blank"
                            );
                          }}
                          className="rounded-full bg-indigo-ai/20 px-3 py-1 text-xs font-semibold text-indigo-ai transition-all hover:bg-indigo-ai/30 hover:scale-105"
                          title={`Search for ${radical}`}
                        >
                          {radical}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {isJpToEn && card.radicals && card.radicals.length > 0 && (
                  <div className="mt-4 w-full" onClick={(e) => e.stopPropagation()}>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-muted font-display text-center">
                      Radicals
                    </p>
                    <div className="mt-2 flex flex-wrap justify-center gap-2">
                      {card.radicals.map((radical, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open(
                              `/kanji?search=${encodeURIComponent(radical)}`,
                              "_blank"
                            );
                          }}
                          className="rounded-full bg-indigo-ai/20 px-3 py-1 text-xs font-semibold text-indigo-ai transition-all hover:bg-indigo-ai/30 hover:scale-105"
                          title={`Search for ${radical}`}
                        >
                          {radical}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="mt-5 text-xs text-muted/80">Tap or press Space to flip</p>
                {!isJpToEn && onToggleHint && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleHint();
                    }}
                    disabled={generatingMnemonic}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border-2 border-mint/30 bg-mint/5 px-4 py-2 text-xs font-bold text-mint transition-colors hover:bg-mint/10 disabled:opacity-50"
                  >
                    <Lightbulb size={14} />
                    <span>
                      {generatingMnemonic
                        ? "Generating..."
                        : showHint
                        ? "Hide hint"
                        : "Show hint"}
                    </span>
                  </button>
                )}
                {isJpToEn && onToggleHint && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleHint();
                    }}
                    disabled={generatingMnemonic}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border-2 border-mint/30 bg-mint/5 px-4 py-2 text-xs font-bold text-mint transition-colors hover:bg-mint/10 disabled:opacity-50"
                  >
                    <Lightbulb size={14} />
                    <span>
                      {generatingMnemonic
                        ? "Generating..."
                        : showHint
                        ? "Hide hint"
                        : "Show hint"}
                    </span>
                  </button>
                )}
                {showHint && !isJpToEn && card.mnemonic && (
                  <div
                    className="mt-3 w-full space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="rounded-2xl border-2 border-mint/30 bg-mint/5 px-3 py-2 text-left">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-mint font-display flex items-center gap-1">
                        <Lightbulb size={12} /> Mnemonic
                      </p>
                      <p className="mt-1 text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                        {card.mnemonic}
                      </p>
                    </div>
                    {onGenerateMnemonic && (
                      <button
                        type="button"
                        onClick={() => onGenerateMnemonic(true)}
                        disabled={generatingMnemonic}
                        className="w-full inline-flex items-center justify-center gap-1 rounded-full border-2 border-mint/30 bg-mint/10 px-3 py-1.5 text-xs font-bold text-mint transition-all hover:bg-mint/20 disabled:opacity-50"
                      >
                        <ArrowClockwise size={12} />
                        <span>
                          {generatingMnemonic ? "Regenerating..." : "Regenerate"}
                        </span>
                      </button>
                    )}
                  </div>
                )}
                {showHint && isJpToEn && card.mnemonic && (
                  <div
                    className="mt-3 w-full space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="rounded-2xl border-2 border-mint/30 bg-mint/5 px-3 py-2 text-left">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-mint font-display flex items-center gap-1">
                        <Lightbulb size={12} /> Mnemonic
                      </p>
                      <p className="mt-1 text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                        {card.mnemonic}
                      </p>
                    </div>
                    {onGenerateMnemonic && (
                      <button
                        type="button"
                        onClick={() => onGenerateMnemonic(true)}
                        disabled={generatingMnemonic}
                        className="w-full inline-flex items-center justify-center gap-1 rounded-full border-2 border-mint/30 bg-mint/10 px-3 py-1.5 text-xs font-bold text-mint transition-all hover:bg-mint/20 disabled:opacity-50"
                      >
                        <ArrowClockwise size={12} />
                        <span>
                          {generatingMnemonic ? "Regenerating..." : "Regenerate"}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            </div>{/* end card-front-scroll */}
          </div>

          {/* ── BACK ──────────────────────────────────────────────────── */}
          <div className="card-back">
            {/* Speaker button sits outside the scroll container so its
                absolute positioning anchors to the card face, not the scroll div */}
            {isVocab ? (
              <SpeakerButton text={card.word || ""} />
            ) : (
              <SpeakerButton
                text={
                  (card.readingsKun && card.readingsKun[0]) ||
                  (card.readingsOn && card.readingsOn[0]) ||
                  card.character ||
                  ""
                }
              />
            )}
            <div
              className="card-back-scroll"
              onClick={(e) => {
                // Only stop propagation if click was on an interactive child.
                // Otherwise bubble up to .card-inner -> onFlip -> flip-back works.
                const target = e.target as HTMLElement | null;
                if (
                  target &&
                  (target.closest("button") ||
                    target.closest("a") ||
                    target.hasAttribute("data-stop-flip"))
                ) {
                  e.stopPropagation();
                }
              }}
            >
              {isVocab ? (
                isJpToEn ? (
                  // Task 1: Vocab JP→EN back = LARGE JP word, base/conjugation,
                  // then hiragana reading, NO romaji, then English meaning, POS, conjugation
                  <div className="flex flex-col items-center w-full text-center gap-1.5">
                    <span className="font-jp text-4xl font-bold text-indigo-ai leading-tight">
                      {card.word && card.reading && showFurigana ? (
                        <Furigana word={card.word} reading={card.reading} className="text-4xl" size="normal" />
                      ) : (
                        card.word
                      )}
                    </span>
                    <ConjugationBadge
                      formType={card.formType}
                      dictionary={card.dictionary}
                    />
                    {card.reading && (
                      <p className="font-jp text-xl font-bold text-foreground mt-1">
                        {card.reading}
                      </p>
                    )}
                    <p className="mt-2.5 text-xl font-bold text-foreground">
                      {card.meaning}
                    </p>
                    {card.partOfSpeech && (
                      <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-muted font-display">
                        {card.partOfSpeech}
                      </p>
                    )}
                    {formLabel(card.formType) && (
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-indigo-ai font-display">
                        {formLabel(card.formType)}
                      </p>
                    )}
                    {card.word && <KanjiBreakdown word={card.word} center />}
                  </div>
                ) : (
                  // Task 2: Vocab EN→JP back = JP word w/ furigana + speaker + conjugation
                  <div className="flex flex-col items-center w-full text-center gap-1.5">
                    <span className="font-jp text-4xl font-bold text-indigo-ai leading-tight">
                      {card.word && card.reading && showFurigana ? (
                        <Furigana word={card.word} reading={card.reading} className="text-4xl" size="normal" />
                      ) : (
                        card.word
                      )}
                    </span>
                    {card.reading && (
                      <p className="font-jp text-xl font-bold text-muted mt-1">
                        {card.reading}
                      </p>
                    )}
                    <ConjugationBadge
                      formType={card.formType}
                      dictionary={card.dictionary}
                    />
                    {formLabel(card.formType) && (
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-indigo-ai font-display">
                        {formLabel(card.formType)}
                      </p>
                    )}
                    {card.word && <KanjiBreakdown word={card.word} center />}
                  </div>
                )
              ) : (
                // Task 3: Kanji back — keep existing (readings + meanings + radicals + mnemonic)
                isJpToEn ? (
                  <div className="flex flex-col items-center w-full text-center gap-1.5">
                    {card.readingsOn && card.readingsOn.length > 0 && (
                      <p className="font-jp text-2xl font-bold text-indigo-ai">
                        {card.readingsOn.join(", ")}
                      </p>
                    )}
                    {card.readingsKun && card.readingsKun.length > 0 && (
                      <p className="font-jp text-xl font-bold text-foreground mt-0.5">
                        {card.readingsKun.join(", ")}
                      </p>
                    )}
                    <p className="mt-2.5 text-xl font-bold text-foreground">
                      {card.customMeaning || card.meanings?.join(", ")}
                    </p>
                    {(card.heisigNumber || card.heisigLesson || card.customMeaning) && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
                        {card.heisigNumber && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber/15 text-amber border border-amber/30">
                            Frame #{card.heisigNumber}
                          </span>
                        )}
                        {card.heisigLesson && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-ai/15 text-indigo-ai border border-indigo-ai/30">
                            Lesson {card.heisigLesson}
                          </span>
                        )}
                        {card.customMeaning && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-mint/15 text-mint border border-mint/30">
                            RTK: {card.customMeaning}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-muted font-display">
                      Kanji
                    </p>
                    {card.radicals && card.radicals.length > 0 && (
                      <div className="mt-3 rounded-2xl bg-surface/50 px-3 py-2 w-full" onClick={(e) => e.stopPropagation()} data-stop-flip>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-muted font-display">
                          Radicals
                        </p>
                        <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                          {card.radicals.map((radical, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                window.open(
                                  `/kanji?search=${encodeURIComponent(radical)}`,
                                  "_blank"
                                );
                              }}
                              className="rounded-full bg-indigo-ai/20 px-2.5 py-0.5 text-xs font-semibold text-indigo-ai transition-all hover:bg-indigo-ai/30 hover:scale-105"
                              title={`Search for ${radical}`}
                            >
                              {radical}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {card.primitives && card.primitives.length > 0 && (
                      <div className="mt-3 rounded-2xl bg-amber/5 border border-amber/20 px-3 py-2 w-full" onClick={(e) => e.stopPropagation()} data-stop-flip>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber font-display mb-1.5">
                          Primitive Buildup
                        </p>
                        <div className="flex flex-wrap justify-center items-center gap-1.5">
                          {card.primitives.map((prim, idx) => (
                            <span key={idx} className="flex items-center gap-1.5">
                              <span className="font-jp text-base font-bold px-2 py-0.5 rounded-lg bg-card border border-border">
                                {prim}
                              </span>
                              {idx < card.primitives!.length - 1 && (
                                <span className="text-muted text-xs">→</span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {card.mnemonic && (
                      <div className="mt-3 rounded-2xl border-2 border-mint/30 bg-mint/5 px-3 py-2 text-left w-full">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-mint font-display flex items-center gap-1">
                          <Lightbulb size={12} /> Mnemonic
                        </p>
                        <p className="mt-1 text-xs text-foreground leading-relaxed">
                          {card.mnemonic}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center w-full text-center gap-1.5">
                    <p className="font-jp text-4xl font-bold text-indigo-ai leading-tight">
                      {card.character}
                    </p>
                    {(card.readingsOn || card.readingsKun) && (
                      <p className="mt-2 text-sm font-jp text-muted">
                        {[...(card.readingsOn || []), ...(card.readingsKun || [])].join(", ")}
                      </p>
                    )}
                    <ConjugationBadge
                      formType={card.formType}
                      dictionary={card.dictionary}
                    />
                    {card.mnemonic && (
                      <div className="mt-3 rounded-2xl border-2 border-mint/30 bg-mint/5 px-3 py-2 text-left w-full">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-mint font-display flex items-center gap-1">
                          <Lightbulb size={12} /> Mnemonic
                        </p>
                        <p className="mt-1 text-xs text-foreground leading-relaxed">
                          {card.mnemonic}
                        </p>
                      </div>
                    )}
                  </div>
                )
              )}
              <CardExtras card={card} />
            </div>
          </div>
        </div>
      </div>

      {/* Grade buttons only when FLIPPED; 2-button recall-time grading */}
      {flipped ? (
        <div className="flex flex-col items-center w-full max-w-md gap-2">
          <div className="grid w-full grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onGrade(0)}
              className={`flex flex-col items-center justify-center rounded-2xl py-3 px-3 text-sm font-bold shadow-sm transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-[2px] ${GRADES[0].color}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowClockwise size={17} weight="bold" />
                <span>Forgot</span>
              </span>
              <span className="mt-0.5 text-[11px] font-semibold opacity-90">
                {intervalPreviews[0]}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onGrade(autoGrade)}
              className={`flex flex-col items-center justify-center rounded-2xl py-3 px-3 text-sm font-bold shadow-sm transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-[2px] ${autoMeta.color}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <AutoIcon size={17} weight="bold" />
                <span>Got it · {gradeName(autoGrade)}</span>
              </span>
              <span className="mt-0.5 text-[11px] font-semibold opacity-90">
                {(effectiveElapsedMs / 1000).toFixed(1)}s · {intervalPreviews[autoGrade]}
              </span>
            </button>
          </div>
          {disabledGrades && disabledGrades.includes(2) && disabledGrades.includes(3) && (
            <p className="text-[11px] font-semibold text-sakura flex items-center gap-1 animate-pulse">
              <span>⚠️</span>
              <span>Card was missed earlier — capped at Hard</span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm font-medium text-muted">
          {isJpToEn
            ? isVocab
              ? "What does this mean?"
              : "What does this kanji mean?"
            : isVocab
            ? "How do you say this in Japanese?"
            : "Which kanji means this?"}
        </p>
      )}
    </div>
  );
}
