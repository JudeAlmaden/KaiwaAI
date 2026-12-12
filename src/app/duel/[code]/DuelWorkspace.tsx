"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkSimple,
  ChartBar,
  Check,
  ClockCounterClockwise,
  Flame,
  Lightbulb,
  Lock,
  MagnifyingGlass,
  ShareNetwork,
  SpeakerHigh,
  Trophy,
  X,
} from "@phosphor-icons/react";
import { canSpeak, speakJa } from "@/lib/speak";
import { type DuelDirection, type DuelMasteryLevel } from "@/lib/duel/engine";
import { formatRelativeDue } from "@/lib/review/session-ready";
import type { DuelWordInput } from "@/lib/duel/queries";
import WordContributionBuilder from "@/components/duel/WordContributionBuilder";
import ShareDuelCard from "@/components/duel/ShareDuelCard";
import UserAvatar from "@/components/UserAvatar";

type ReviewCardItem = {
  entryId: string;
  prompt: string;
  reading: string;
  speakWord: string | null;
  contributorName: string;
  hint: string;
  direction: DuelDirection;
  isNewContribution: boolean;
  retrievabilityBefore: number;
  choices: string[];
};

type EntryDirProgress = {
  direction: DuelDirection;
  mastery: DuelMasteryLevel;
  nextReview: string | null;
  stability: number;
  repetitions: number;
  pointsEarned: number;
};

type DuelEntryItem = {
  id: string;
  turnNumber: number;
  contributorId: string;
  contributorName: string;
  isMine: boolean;
  word: string;
  reading: string;
  meaning: string;
  hint: string;
  associationPrompt: string | null;
  anyDue: boolean;
  directions: EntryDirProgress[];
  createdAt: string;
};

type PlayerStats = {
  totalPoints: number;
  masteredWords: number;
  learningWords: number;
  dueCount: number;
  streak: number;
  recognitionMastered: number;
  productionMastered: number;
};

type ActivityItem = {
  id: string;
  userName: string;
  isMine: boolean;
  word: string;
  reading: string;
  direction: string;
  grade: number;
  pointsAwarded: number;
  createdAt: string;
};

type NewWordToLearn = {
  entryId: string;
  word: string;
  reading: string;
  meaning: string;
  hint: string;
  contributorName: string;
};

type FriendSummaryItem = {
  word: string;
  reading: string;
  correct: boolean;
  pointsAwarded: number;
};

type DuelMatchState = {
  id: string;
  code: string;
  turnNumber: number;
  isMyTurn: boolean;
  waitingForJoin: boolean;
  canSubmitTurn: boolean;
  requiredNewRemaining: number;
  deckLocked: boolean;
  newWordToLearn: NewWordToLearn | null;
  friendSummary: FriendSummaryItem[];
  nextDueAt: string | null;
  me: { id: string; name: string | null; avatarUrl?: string | null };
  friend: { id: string; name: string | null; avatarUrl?: string | null } | null;
  myStats: PlayerStats;
  friendStats: PlayerStats | null;
  sharedStats: {
    totalWords: number;
    completedTurns: number;
    masteredTogether: number;
  };
  reviewQueue: ReviewCardItem[];
  entries: DuelEntryItem[];
  activity: ActivityItem[];
};

type TabId = "review" | "deck" | "progress" | "activity";
type DeckFilter = "all" | "mine" | "friend" | "due" | "learning" | "mastered";

const DIR_LABELS: Record<DuelDirection, string> = {
  ja_to_en: "JP → EN",
  en_to_ja: "EN → JP",
  assoc_to_ja: "Association → JP",
};

const MASTERY_STYLES: Record<DuelMasteryLevel, string> = {
  New: "bg-border/60 text-muted",
  Learning: "bg-amber-500/15 text-amber-600",
  Familiar: "bg-sky-500/15 text-sky-600",
  Strong: "bg-indigo-ai/15 text-indigo-ai",
  Mastered: "bg-emerald-500/15 text-emerald-600",
};

const MILESTONES = [10, 25, 50, 100];

export default function DuelWorkspace({ code }: { code: string }) {
  const [match, setMatch] = useState<DuelMatchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("review");

  // 6-choice quiz feedback state (server-backed retries via reviewQueue)
  const [grading, setGrading] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [peekedHint, setPeekedHint] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState<{
    correct: boolean;
    correctAnswer: string;
    pointsAwarded: number;
  } | null>(null);
  const [sessionStats, setSessionStats] = useState({ correct: 0, total: 0, points: 0 });

  // Contribution & post-turn share state
  const [readyToAddChallenge, setReadyToAddChallenge] = useState(false);
  const [submittingTurn, setSubmittingTurn] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [justSharedTurn, setJustSharedTurn] = useState<number | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  // Deck filter, search, infinite scroll & inspect state
  const [deckFilter, setDeckFilter] = useState<DeckFilter>("all");
  const [deckSearch, setDeckSearch] = useState("");
  const [visibleDeckCount, setVisibleDeckCount] = useState(16);
  const deckSentinelRef = useRef<HTMLDivElement | null>(null);
  const [inspectedEntry, setInspectedEntry] = useState<DuelEntryItem | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [learnedEntryIds, setLearnedEntryIds] = useState<Set<string>>(new Set());

  const loadMatch = useCallback(async () => {
    try {
      const res = await fetch(`/api/duel/${code}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not load match.");
        return;
      }
      setMatch(data.match);
    } catch {
      setError("Network error while loading match.");
    }
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/duel/${code}`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) setError(data.error ?? "Could not load match.");
        else setMatch(data.match);
      })
      .catch(() => {
        if (!cancelled) setError("Network error while loading match.");
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const currentCard = match?.reviewQueue[0] ?? null;

  async function handlePickChoice(choice: string) {
    if (!currentCard || grading || answerFeedback) return;
    setSelectedChoice(choice);

    setGrading(true);
    try {
      const res = await fetch(`/api/duel/${code}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryId: currentCard.entryId,
          direction: currentCard.direction,
          chosenChoice: choice,
          usedHint: peekedHint,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAnswerFeedback({
          correct: Boolean(data.correct),
          correctAnswer: data.correctAnswer,
          pointsAwarded: data.pointsAwarded ?? 0,
        });
        setSessionStats((prev) => ({
          correct: prev.correct + (data.correct ? 1 : 0),
          total: prev.total + 1,
          points: prev.points + (data.pointsAwarded ?? 0),
        }));
      }
    } finally {
      setGrading(false);
    }
  }

  async function handleNextCard() {
    const wasCorrect = answerFeedback?.correct ?? false;
    const missedNewEntryId =
      !wasCorrect && currentCard?.isNewContribution ? currentCard.entryId : null;

    setSelectedChoice(null);
    setAnswerFeedback(null);
    setPeekedHint(false);

    if (missedNewEntryId) {
      setLearnedEntryIds((prev) => {
        const next = new Set(prev);
        next.delete(missedNewEntryId);
        return next;
      });
    }

    // Optimistically drop the graded card so the next one appears instantly.
    // The refetch reconciles the queue in the background. Skip this when a
    // missed new word must be re-learned, or when this was the last card, so
    // the server-driven Learn / Add Challenge state is correct.
    if (match && match.reviewQueue.length > 1 && !missedNewEntryId) {
      setMatch((prev) =>
        prev ? { ...prev, reviewQueue: prev.reviewQueue.slice(1) } : prev
      );
      void loadMatch();
      return;
    }

    await loadMatch();
  }

  async function handleSubmitTurn(word: DuelWordInput) {
    setSubmittingTurn(true);
    setTurnError(null);
    try {
      const res = await fetch(`/api/duel/${code}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTurnError(data.error ?? "Could not submit turn.");
        return;
      }
      setJustSharedTurn(data.turnNumber);
      setReadyToAddChallenge(false);
      setSessionStats({ correct: 0, total: 0, points: 0 });
      await loadMatch();
    } catch {
      setTurnError("Network error while submitting turn.");
    } finally {
      setSubmittingTurn(false);
    }
  }

  async function handleSaveWordPayload(id: string, word: string, reading: string, meaning: string) {
    if (savedIds.has(id)) return;
    // Optimistic: mark saved right away, then roll back if the POST fails.
    setSavedIds((prev) => new Set(prev).add(id));
    try {
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: {
            word,
            reading,
            romaji: "",
            meaning,
            pos: "noun",
          },
        }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleSaveToPersonalVocab(entry: DuelEntryItem) {
    await handleSaveWordPayload(entry.id, entry.word, entry.reading, entry.meaning);
  }

  const filteredEntries = useMemo(() => {
    if (!match) return [];
    const q = deckSearch.trim().toLowerCase();
    return match.entries.filter((e) => {
      if (deckFilter === "mine" && !e.isMine) return false;
      if (deckFilter === "friend" && e.isMine) return false;
      if (deckFilter === "due" && !e.anyDue) return false;
      if (
        deckFilter === "learning" &&
        !e.directions.some((d) => d.mastery === "Learning" || d.mastery === "Familiar")
      ) {
        return false;
      }
      if (
        deckFilter === "mastered" &&
        !e.directions.every((d) => d.mastery === "Strong" || d.mastery === "Mastered")
      ) {
        return false;
      }
      if (!q) return true;
      return (
        e.word.toLowerCase().includes(q) ||
        e.reading.toLowerCase().includes(q) ||
        e.meaning.toLowerCase().includes(q) ||
        e.hint.toLowerCase().includes(q) ||
        e.contributorName.toLowerCase().includes(q)
      );
    });
  }, [match, deckFilter, deckSearch]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleDeckCount),
    [filteredEntries, visibleDeckCount]
  );
  const hasMoreDeck = visibleEntries.length < filteredEntries.length;

  useEffect(() => {
    if (tab !== "deck" || !hasMoreDeck) return;
    const node = deckSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleDeckCount((prev) => prev + 16);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [tab, hasMoreDeck]);

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
        <h1 className="font-display text-xl font-bold">{error}</h1>
        <Link
          href="/duel"
          className="mt-4 rounded-2xl bg-indigo-ai px-5 py-2.5 text-sm font-bold text-white"
        >
          Back to Duels
        </Link>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="mx-auto max-w-3xl p-6 space-y-4">
        <div className="h-20 animate-pulse rounded-3xl bg-card border border-border" />
        <div className="h-64 animate-pulse rounded-3xl bg-card border border-border" />
      </div>
    );
  }

  const nextMilestone =
    MILESTONES.find((m) => m > match.sharedStats.masteredTogether) ?? 100;

  return (
    <div className="min-h-screen bg-background pb-14">
      {/* Top Match Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="flex w-full items-center justify-between gap-2 border-b border-border/60 px-3 sm:px-5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/duel"
              aria-label="Back to Duels"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-muted hover:text-foreground"
            >
              <ArrowLeft size={16} weight="bold" />
            </Link>
            <div className="flex shrink-0 -space-x-2">
              <UserAvatar name={match.me.name} avatarUrl={match.me.avatarUrl} size={30} className="ring-2 ring-card" />
              {match.friend && (
                <UserAvatar name={match.friend.name} avatarUrl={match.friend.avatarUrl} size={30} className="ring-2 ring-card" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-display text-sm sm:text-base font-bold truncate">
                  {match.me.name ?? "You"} vs {match.friend?.name ?? "Waiting..."}
                </h1>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    match.isMyTurn
                      ? "bg-indigo-ai text-white"
                      : "bg-border/60 text-muted"
                  }`}
                >
                  {match.waitingForJoin
                    ? "Waiting"
                    : match.isMyTurn
                      ? "Your Turn"
                      : "Friend's Turn"}
                </span>
              </div>
              <p className="text-[11px] text-muted truncate">
                Turn {match.turnNumber} · {match.sharedStats.totalWords} words ·{" "}
                {match.myStats.totalPoints} pts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-ai/10 px-2.5 sm:px-3 py-1.5 text-xs font-extrabold text-indigo-ai hover:bg-indigo-ai/20 cursor-pointer"
          >
            <ShareNetwork size={14} weight="bold" />
            <span className="hidden xs:inline sm:inline">Share</span>
          </button>
        </div>

        {/* 4-tab navigation */}
        <div className="mx-auto grid max-w-3xl grid-cols-4 gap-1 px-3 sm:px-4 py-2">
          {(
            [
              { id: "review", label: "Review", badge: match.reviewQueue.length },
              {
                id: "deck",
                label: "Deck",
                badge: match.entries.length,
                locked: match.deckLocked,
              },
              { id: "progress", label: "Progress" },
              { id: "activity", label: "Activity" },
            ] as { id: TabId; label: string; badge?: number; locked?: boolean }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                tab === t.id
                  ? "bg-indigo-ai text-white shadow-sm"
                  : "text-muted hover:bg-border/40"
              }`}
            >
              {t.locked && <Lock size={11} weight="bold" />}
              <span>{t.label}</span>
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                    tab === t.id ? "bg-white/25 text-white" : "bg-border/60 text-muted"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-3 py-3 sm:p-4 space-y-3.5 sm:space-y-4">
        {/* ── TAB 1: 3-PHASE TURN FLOW (LEARN → REVIEW → ADD CHALLENGE) ────── */}
        {tab === "review" && (
          <div className="space-y-3">
            {match.isMyTurn && match.friendSummary.length > 0 && justSharedTurn === null && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card/60 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-muted">
                    {match.friend?.name ?? "Friend"}&apos;s last turn:
                  </span>
                  <span className="font-extrabold text-emerald-600">
                    {match.friendSummary.filter((s) => s.correct).length}/
                    {match.friendSummary.length} recalled
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {match.friendSummary.map((s, idx) => (
                    <span
                      key={`${s.word}-${idx}`}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        s.correct
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      <span className="font-jp">{s.word}</span>
                      <span>{s.correct ? "✓" : "✗"}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {match.isMyTurn && justSharedTurn === null && (() => {
              const inLearn = Boolean(
                match.newWordToLearn && !learnedEntryIds.has(match.newWordToLearn.entryId)
              );
              const inReview = !inLearn && (Boolean(currentCard) || (match.canSubmitTurn && sessionStats.total > 0 && !readyToAddChallenge));
              const activePhase = inLearn ? 1 : inReview ? 2 : 3;
              const phases = [
                { num: 1, label: "Learn" },
                { num: 2, label: "Review" },
                { num: 3, label: "Add Challenge" },
              ];
              return (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card/80 px-4 py-2.5">
                  {phases.map((p, idx) => {
                    const done = p.num < activePhase;
                    const active = p.num === activePhase;
                    return (
                      <div key={p.num} className="flex items-center gap-2 min-w-0">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                            done
                              ? "bg-emerald-500 text-white"
                              : active
                                ? "bg-indigo-ai text-white"
                                : "bg-border/60 text-muted"
                          }`}
                        >
                          {done ? "✓" : p.num}
                        </span>
                        <span
                          className={`truncate text-xs font-bold ${
                            active ? "text-foreground" : done ? "text-emerald-600" : "text-muted"
                          }`}
                        >
                          {p.label}
                        </span>
                        {idx < phases.length - 1 && (
                          <span className="hidden sm:inline text-muted/40 pl-1">→</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {justSharedTurn !== null && !match.isMyTurn ? (
              <ShareDuelCard
                code={match.code}
                title={`Turn ${justSharedTurn} Sent!`}
                message={`I just finished reviewing and added a new word to our Shared Vocab (Turn ${justSharedTurn}). Your turn!`}
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <span className="text-xs text-muted">
                      Waiting on {match.friend?.name ?? "your friend"}&apos;s turn
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        href="/duel"
                        className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:border-indigo-ai"
                      >
                        All Duels
                      </Link>
                      <button
                        type="button"
                        onClick={() => setJustSharedTurn(null)}
                        className="rounded-xl bg-indigo-ai/10 px-3 py-1.5 text-xs font-extrabold text-indigo-ai hover:bg-indigo-ai/20 cursor-pointer"
                      >
                        {match.reviewQueue.length > 0
                          ? `Review ${match.reviewQueue.length} due card${match.reviewQueue.length === 1 ? "" : "s"}`
                          : "Done"}
                      </button>
                    </div>
                  </div>
                }
              />
            ) : match.newWordToLearn && !learnedEntryIds.has(match.newWordToLearn.entryId) ? (
              /* STEP 1: LEARN FRIEND'S NEW WORD BEFORE THE QUIZ */
              <div className="rounded-3xl border-2 border-indigo-ai/30 bg-card p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold text-amber-600">
                    New from {match.newWordToLearn.contributorName}
                  </span>
                  <span className="text-xs font-bold text-indigo-ai">Step 1 · Learn First</span>
                </div>

                <div className="py-3 text-center space-y-2">
                  <div className="flex items-center justify-center gap-2">
                    <p className="font-jp text-3xl sm:text-4xl font-bold text-foreground">
                      {match.newWordToLearn.word}
                    </p>
                    {canSpeak() && (
                      <button
                        type="button"
                        onClick={() => speakJa(match.newWordToLearn!.word)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-ai/10 text-indigo-ai hover:bg-indigo-ai/20 cursor-pointer"
                      >
                        <SpeakerHigh size={18} weight="fill" />
                      </button>
                    )}
                  </div>
                  {match.newWordToLearn.reading && (
                    <p className="font-jp text-base text-indigo-ai/80">
                      {match.newWordToLearn.reading}
                    </p>
                  )}
                  <p className="font-display text-lg font-bold text-foreground pt-1">
                    {match.newWordToLearn.meaning}
                  </p>
                  {match.newWordToLearn.hint && (
                    <p className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 mt-2">
                      <span className="font-extrabold">
                        {match.newWordToLearn.contributorName}:
                      </span>
                      <span>&ldquo;{match.newWordToLearn.hint}&rdquo;</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveWordPayload(
                        match.newWordToLearn!.entryId,
                        match.newWordToLearn!.word,
                        match.newWordToLearn!.reading,
                        match.newWordToLearn!.meaning
                      )
                    }
                    disabled={savedIds.has(match.newWordToLearn.entryId)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition cursor-pointer ${
                      savedIds.has(match.newWordToLearn.entryId)
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                        : "border-border bg-bg text-foreground hover:border-indigo-ai"
                    }`}
                  >
                    {savedIds.has(match.newWordToLearn.entryId) ? (
                      <>
                        <Check size={14} weight="bold" /> Saved to /vocab
                      </>
                    ) : (
                      <>
                        <BookmarkSimple size={14} weight="bold" /> Save to my /vocab
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLearnedEntryIds((prev) =>
                        new Set(prev).add(match.newWordToLearn!.entryId)
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-ai px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:brightness-105 cursor-pointer"
                  >
                    Got it — Start Quiz ({match.reviewQueue.length} cards)
                    <ArrowRight size={14} weight="bold" />
                  </button>
                </div>
              </div>
            ) : currentCard ? (
              /* STEP 2: 6-CHOICE QUIZ */
              <div className="rounded-3xl border-2 border-border bg-card p-5 sm:p-6 shadow-sm space-y-5">
                {/* Progress & Badges */}
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-ai/10 px-3 py-1 text-[11px] font-extrabold text-indigo-ai">
                    {DIR_LABELS[currentCard.direction]}
                  </span>
                  <div className="flex items-center gap-2">
                    {currentCard.isNewContribution && (
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-600">
                        New from {currentCard.contributorName}
                      </span>
                    )}
                    <span className="text-xs font-bold text-muted">
                      {match.reviewQueue.length} remaining
                    </span>
                  </div>
                </div>

                {/* Card Prompt */}
                <div className="py-4 text-center space-y-2">
                  <div className="flex items-center justify-center gap-2">
                    <p
                      className={`${
                        currentCard.direction === "ja_to_en"
                          ? "font-jp text-3xl sm:text-4xl"
                          : "font-display text-2xl sm:text-3xl"
                      } font-bold text-foreground`}
                    >
                      {currentCard.prompt}
                    </p>
                    {currentCard.speakWord && canSpeak() && (
                      <button
                        type="button"
                        onClick={() => speakJa(currentCard.speakWord!)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-ai/10 text-indigo-ai hover:bg-indigo-ai/20 cursor-pointer"
                      >
                        <SpeakerHigh size={18} weight="fill" />
                      </button>
                    )}
                  </div>
                  {currentCard.reading && (
                    <p className="font-jp text-base text-indigo-ai/80">
                      {currentCard.reading}
                    </p>
                  )}

                  {/* Hint: hidden by default on review; peeking halves points awarded */}
                  {currentCard.hint && (
                    <div className="pt-1.5">
                      {peekedHint ? (
                        <p className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                          <span className="font-extrabold">{currentCard.contributorName}:</span>
                          <span>&ldquo;{currentCard.hint}&rdquo;</span>
                          <span className="text-[10px] opacity-75">(½ pts)</span>
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPeekedHint(true)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-muted hover:text-indigo-ai cursor-pointer"
                        >
                          <Lightbulb size={14} /> Tap to peek {currentCard.contributorName}&apos;s hint (-50% pts)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 6 Multiple-Choice Options */}
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {currentCard.choices.map((choice) => {
                    const isSelected = selectedChoice === choice;
                    const isCorrectChoice =
                      answerFeedback && choice === answerFeedback.correctAnswer;
                    let cls =
                      "border-border bg-background text-foreground hover:border-indigo-ai";
                    if (answerFeedback) {
                      if (isCorrectChoice) {
                        cls = "border-emerald-500 bg-emerald-500/15 text-emerald-700";
                      } else if (isSelected && !answerFeedback.correct) {
                        cls = "border-rose-500 bg-rose-500/15 text-rose-700";
                      } else {
                        cls = "border-border bg-background/60 text-muted opacity-60";
                      }
                    }

                    return (
                      <button
                        key={choice}
                        type="button"
                        disabled={grading || Boolean(answerFeedback)}
                        onClick={() => handlePickChoice(choice)}
                        className={`rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold transition cursor-pointer ${cls}`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>

                {/* Instant Answer Feedback + Next Button */}
                {answerFeedback && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background p-3.5">
                    <div className="space-y-0.5">
                      <p
                        className={`text-sm font-extrabold ${
                          answerFeedback.correct ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {answerFeedback.correct
                          ? `Correct! +${answerFeedback.pointsAwarded} pts`
                          : `Not quite — Answer: ${answerFeedback.correctAnswer}`}
                      </p>
                      {!answerFeedback.correct && currentCard.hint && (
                        <p className="text-xs text-muted">
                          Hint: &ldquo;{currentCard.hint}&rdquo;
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleNextCard}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-ai px-4 py-2 text-xs font-extrabold text-white hover:brightness-105 cursor-pointer"
                    >
                      {answerFeedback.correct && match.reviewQueue.length <= 1
                        ? "Finish Quiz"
                        : !answerFeedback.correct && currentCard.isNewContribution
                          ? "Re-learn Word"
                          : "Next Card"}
                      <ArrowRight size={14} weight="bold" />
                    </button>
                  </div>
                )}
              </div>
            ) : match.canSubmitTurn && sessionStats.total > 0 && !readyToAddChallenge ? (
              /* IN-BETWEEN: REVIEW COMPLETE → ADD CHALLENGE TRANSITION */
              <div className="rounded-3xl border-2 border-emerald-500/30 bg-card p-6 text-center shadow-sm space-y-4">
                <span className="inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-extrabold text-emerald-600">
                  Phase 2 Complete
                </span>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-bold text-foreground">
                    Review Done! {sessionStats.correct}/{sessionStats.total} right
                  </h2>
                  <p className="text-xs font-bold text-emerald-600">
                    +{sessionStats.points} retention pts earned
                  </p>
                  <p className="pt-1 text-xs text-muted">
                    Next up: pick +1 Japanese word to challenge {match.friend?.name ?? "your friend"} on the next turn.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReadyToAddChallenge(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-ai px-6 py-3 text-xs font-extrabold text-white shadow-sm hover:brightness-105 cursor-pointer"
                >
                  Continue to Add Challenge
                  <ArrowRight size={14} weight="bold" />
                </button>
              </div>
            ) : match.canSubmitTurn ? (
              /* STEP 3: ADD +1 NEW WORD / CHALLENGE */
              <div className="rounded-3xl border-2 border-border bg-card p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-foreground">
                      Send Your Challenge
                    </h2>
                    <p className="text-xs text-muted">
                      Pick +1 Japanese word for {match.friend?.name ?? "your friend"} to learn and guess.
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-indigo-ai/10 px-2.5 py-1 text-[11px] font-extrabold text-indigo-ai">
                    Turn {match.turnNumber + 1}
                  </span>
                </div>
                <WordContributionBuilder
                  submitLabel="Submit Word & Pass Turn"
                  submitting={submittingTurn}
                  error={turnError}
                  onSubmit={handleSubmitTurn}
                />
              </div>
            ) : (
              /* WAITING ON FRIEND */
              <div className="rounded-3xl border-2 border-border bg-card p-6 text-center space-y-3">
                <p className="font-display text-lg font-bold">
                  {match.waitingForJoin
                    ? "Waiting for your friend to join"
                    : `Waiting on ${match.friend?.name ?? "your friend"}'s turn`}
                </p>
                <p className="text-xs text-muted">
                  All caught up on due reviews!
                  {(() => {
                    const nextIn = formatRelativeDue(match.nextDueAt);
                    return nextIn ? ` Next review in ${nextIn}.` : "";
                  })()}
                </p>
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-ai/10 px-4 py-2 text-xs font-extrabold text-indigo-ai hover:bg-indigo-ai/20 cursor-pointer"
                >
                  <ShareNetwork size={14} weight="bold" />
                  Send Link / Remind
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: SHARED DECK (LOCKED WHILE REVIEWING) ──────────────────── */}
        {tab === "deck" && (
          match.deckLocked ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border bg-card p-10 text-center space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-ai/10 text-indigo-ai">
                <Lock size={24} weight="duotone" />
              </div>
              <h2 className="font-display text-lg font-bold">Shared Deck Locked</h2>
              <p className="max-w-sm text-xs text-muted">
                Finish your {match.reviewQueue.length} active quiz card
                {match.reviewQueue.length === 1 ? "" : "s"} first so you don&apos;t peek at the answers!
              </p>
              <button
                type="button"
                onClick={() => setTab("review")}
                className="rounded-2xl bg-indigo-ai px-5 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                Back to Quiz
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <MagnifyingGlass
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={deckSearch}
                  onChange={(e) => {
                    setDeckSearch(e.target.value);
                    setVisibleDeckCount(16);
                  }}
                  placeholder="Search shared deck (word, reading, meaning, hint)..."
                  className="w-full rounded-2xl border-2 border-border bg-card pl-9 pr-9 py-2 text-xs sm:text-sm text-foreground outline-none focus:border-indigo-ai"
                />
                {deckSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeckSearch("");
                      setVisibleDeckCount(16);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-border/60 text-muted hover:text-foreground cursor-pointer"
                  >
                    <X size={12} weight="bold" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: `All (${match.entries.length})` },
                    { id: "mine", label: "Added by me" },
                    { id: "friend", label: "Added by friend" },
                    { id: "due", label: "Due" },
                    { id: "learning", label: "Learning" },
                    { id: "mastered", label: "Mastered" },
                  ] as { id: DeckFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setDeckFilter(f.id);
                      setVisibleDeckCount(16);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-bold border transition cursor-pointer ${
                      deckFilter === f.id
                        ? "bg-indigo-ai text-white border-indigo-ai"
                        : "bg-card text-muted border-border hover:border-indigo-ai"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center text-xs text-muted">
                  No words match your current filter/search.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleEntries.map((entry) => {
                  const topMastery = entry.directions[0]?.mastery ?? "New";
                  const isSaved = savedIds.has(entry.id);
                  return (
                    <div
                      key={entry.id}
                      onClick={() => setInspectedEntry(entry)}
                      className="cursor-pointer rounded-2xl border-2 border-border bg-card p-4 transition hover:border-indigo-ai space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="font-jp text-lg font-bold text-foreground">
                              {entry.word}
                            </span>
                            <span className="font-jp text-xs text-indigo-ai/80">
                              {entry.reading}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-muted">{entry.meaning}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${MASTERY_STYLES[topMastery]}`}
                        >
                          {topMastery}
                        </span>
                      </div>

                      {entry.hint && (
                        <p className="text-xs text-muted italic truncate">
                          {entry.contributorName}: &ldquo;{entry.hint}&rdquo;
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] font-bold text-muted">
                          Turn {entry.turnNumber} · {entry.anyDue ? "Due now" : "Scheduled"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {canSpeak() && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                speakJa(entry.word);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-ai/10 text-indigo-ai"
                            >
                              <SpeakerHigh size={13} weight="fill" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSaveToPersonalVocab(entry);
                            }}
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                              isSaved
                                ? "bg-emerald-500/15 text-emerald-600"
                                : "bg-border/50 text-foreground hover:bg-indigo-ai/15 hover:text-indigo-ai"
                            }`}
                          >
                            {isSaved ? <Check size={12} weight="bold" /> : <BookmarkSimple size={12} />}
                            {isSaved ? "Saved" : "Save"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                </div>
              )}
              {hasMoreDeck && (
                <div ref={deckSentinelRef} className="py-3 text-center text-xs text-muted">
                  Loading more words...
                </div>
              )}
            </div>
          )
        )}

        {/* ── TAB 3: PROGRESS ──────────────────────────────────────────────── */}
        {tab === "progress" && (
          <div className="space-y-5">
            {/* Shared Milestones */}
            <div className="rounded-3xl border-2 border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Trophy size={18} className="text-amber-500" weight="duotone" />
                  Shared Milestones
                </h2>
                <span className="text-xs font-bold text-indigo-ai">
                  {match.sharedStats.masteredTogether} / {nextMilestone} mastered together
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-border/60">
                <div
                  className="h-full rounded-full bg-indigo-ai transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((match.sharedStats.masteredTogether / nextMilestone) * 100)
                    )}%`,
                  }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-2xl bg-background p-3">
                  <p className="text-lg font-extrabold text-foreground">
                    {match.sharedStats.totalWords}
                  </p>
                  <p className="text-[11px] text-muted">Shared Words</p>
                </div>
                <div className="rounded-2xl bg-background p-3">
                  <p className="text-lg font-extrabold text-foreground">
                    {match.sharedStats.completedTurns}
                  </p>
                  <p className="text-[11px] text-muted">Turns</p>
                </div>
                <div className="rounded-2xl bg-background p-3">
                  <p className="text-lg font-extrabold text-emerald-600">
                    {match.sharedStats.masteredTogether}
                  </p>
                  <p className="text-[11px] text-muted">Mastered Both</p>
                </div>
              </div>
            </div>

            {/* Individual Comparison */}
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { href: "/profile", label: match.me.name ?? "You", avatarUrl: match.me.avatarUrl, stats: match.myStats, accent: true },
                ...(match.friendStats && match.friend
                  ? [{ href: `/profile/${match.friend.id}`, label: match.friend.name ?? "Friend", avatarUrl: match.friend.avatarUrl, stats: match.friendStats, accent: false }]
                  : []),
              ].map((p) => (
                <div
                  key={p.label}
                  className={`rounded-3xl border-2 p-5 space-y-3 ${
                    p.accent ? "border-indigo-ai/40 bg-indigo-ai/5" : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link href={p.href} className="flex items-center gap-2.5 min-w-0 hover:opacity-80 transition-opacity">
                      <UserAvatar name={p.label} avatarUrl={p.avatarUrl} size={32} />
                      <h3 className="font-display text-base font-bold truncate">{p.label}</h3>
                    </Link>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-extrabold text-amber-600">
                      <Flame size={12} weight="fill" /> {p.stats.streak}d
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-muted">Retention Score</p>
                      <p className="text-base font-extrabold">{p.stats.totalPoints} pts</p>
                    </div>
                    <div>
                      <p className="text-muted">Mastered</p>
                      <p className="text-base font-extrabold">{p.stats.masteredWords}</p>
                    </div>
                    <div>
                      <p className="text-muted">Recognition (JP→EN)</p>
                      <p className="font-bold">{p.stats.recognitionMastered}</p>
                    </div>
                    <div>
                      <p className="text-muted">Production (EN→JP)</p>
                      <p className="font-bold">{p.stats.productionMastered}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── TAB 4: ACTIVITY ──────────────────────────────────────────────── */}
        {tab === "activity" && (
          <div className="rounded-3xl border-2 border-border bg-card p-5 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <ClockCounterClockwise size={18} className="text-indigo-ai" weight="duotone" />
              Recent Review Activity
            </h2>
            {match.activity.length === 0 ? (
              <p className="text-xs text-muted">No reviews logged yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {match.activity.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-foreground">{a.userName}</span>{" "}
                      {a.grade >= 2 ? "recalled" : "missed"}{" "}
                      <span className="font-jp font-bold">{a.word}</span>{" "}
                      <span className="text-muted">
                        ({DIR_LABELS[a.direction as DuelDirection] ?? a.direction})
                      </span>
                      <span className="ml-1.5 text-[11px] text-muted/70">
                        · {new Date(a.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-extrabold ${
                        a.grade >= 2
                          ? a.pointsAwarded > 0
                            ? "text-emerald-600"
                            : "text-emerald-600/70"
                          : "text-rose-500"
                      }`}
                    >
                      {a.grade >= 2 ? `+${a.pointsAwarded} pts` : "Missed"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Per-Entry Direction Progress Inspector Modal */}
      {inspectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setInspectedEntry(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-jp text-2xl font-bold">
                  {inspectedEntry.word}{" "}
                  <span className="text-base font-normal text-indigo-ai">
                    {inspectedEntry.reading}
                  </span>
                </h3>
                <p className="text-sm text-muted">{inspectedEntry.meaning}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedEntry(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-border/50 text-muted"
              >
                <X size={16} />
              </button>
            </div>

            {inspectedEntry.hint && (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                {inspectedEntry.contributorName}: &ldquo;{inspectedEntry.hint}&rdquo;
              </p>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <ChartBar size={14} /> Progress by Recall Direction
              </p>
              {inspectedEntry.directions.map((d) => {
                const dueRel = formatRelativeDue(d.nextReview);
                return (
                  <div
                    key={d.direction}
                    className="flex items-center justify-between rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-foreground">{DIR_LABELS[d.direction]}</p>
                      <p className="text-[11px] text-muted">
                        {dueRel ? (dueRel === "now" ? "Due now" : `Due in ${dueRel}`) : "New"} ·{" "}
                        {d.pointsEarned} pts
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${MASTERY_STYLES[d.mastery]}`}
                    >
                      {d.mastery}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setShowShareModal(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <ShareDuelCard
              code={match.code}
              title="Share Shared Vocab Duel"
              message={`Join our Shared Japanese Vocab Duel (${match.sharedStats.totalWords} words, Turn ${match.turnNumber}) on KaiwaAI!`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
