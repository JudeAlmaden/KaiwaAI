"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Sword } from "@phosphor-icons/react";
import PageHeader from "../PageHeader";
import UserAvatar from "@/components/UserAvatar";

type MatchSummary = {
  id: string;
  code: string;
  turnNumber: number;
  isMyTurn: boolean;
  waitingForJoin: boolean;
  opponentName: string | null;
  opponentAvatarUrl?: string | null;
  wordCount: number;
  dueCount: number;
  nextDueAt: string | null;
  updatedAt: string;
};

function formatNextDue(iso: string | null): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return "Due now";
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `Next in ${Math.max(1, mins)}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `Next in ${hrs}h`;
  const days = Math.round(hrs / 24);
  return `Next in ${days}d`;
}

export default function DuelHubPage() {
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/duel")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) {
          setError(d.error ?? "Failed to load duels.");
          setMatches([]);
          return;
        }
        setMatches(d.matches ?? []);
      })
      .catch(() => {
        setError("Network error while loading duels.");
        setMatches([]);
      });
  }, []);

  return (
    <div className="flex flex-1 flex-col pb-28 px-4 sm:px-8">
      <PageHeader
        title="Shared Vocab Duels"
        jp="語彙デュエル"
        subtitle="Build a shared Japanese deck with a friend, +1 word per turn."
        action={
          <Link
            href="/duel/new"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-ai px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105"
          >
            <Plus size={15} weight="bold" />
            New Duel
          </Link>
        }
      />

      <div className="mx-auto w-full max-w-3xl space-y-3 mt-2">
        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-600">
            {error}
          </div>
        )}
        {matches === null ? (
          <div className="space-y-3">
            <div className="h-20 animate-pulse rounded-2xl bg-card border border-border" />
            <div className="h-20 animate-pulse rounded-2xl bg-card border border-border" />
          </div>
        ) : matches.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border bg-card/50 p-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-ai/10 text-indigo-ai">
              <Sword size={28} weight="duotone" />
            </div>
            <h2 className="mt-4 font-display text-lg font-bold">No active duels yet</h2>
            <p className="mt-1 max-w-sm text-sm text-muted">
              Pick a word from your deck, add a personal hint, and send the link to a friend on Messenger!
            </p>
            <Link
              href="/duel/new"
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-indigo-ai px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:brightness-105"
            >
              <Plus size={16} weight="bold" />
              Start First Duel
            </Link>
          </div>
        ) : (
          matches.map((m) => (
            <Link
              key={m.id}
              href={`/duel/${m.code}`}
              className="flex items-center justify-between gap-4 rounded-2xl border-2 border-border bg-card p-4 transition hover:border-indigo-ai hover:shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  name={m.opponentName}
                  avatarUrl={m.opponentAvatarUrl}
                  size={40}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold text-foreground truncate">
                    {m.opponentName ? `vs ${m.opponentName}` : "Waiting for friend to join"}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      m.isMyTurn
                        ? "bg-indigo-ai text-white"
                        : "bg-border/60 text-muted"
                    }`}
                  >
                    {m.waitingForJoin
                      ? "Invite ready"
                      : m.isMyTurn
                        ? "Your turn"
                        : "Friend's turn"}
                  </span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>Turn {m.turnNumber} · {m.wordCount} shared words</span>
                  {!m.waitingForJoin && m.dueCount > 0 && (
                    <span className="rounded-full bg-amber/15 px-2 py-0.5 text-[10px] font-extrabold text-amber">
                      {m.dueCount} due
                    </span>
                  )}
                  {!m.waitingForJoin && m.dueCount === 0 && formatNextDue(m.nextDueAt) && (
                    <span className="rounded-full bg-border/50 px-2 py-0.5 text-[10px] font-bold text-muted">
                      {formatNextDue(m.nextDueAt)}
                    </span>
                  )}
                </p>
                </div>
              </div>
              <ArrowRight size={18} weight="bold" className="text-indigo-ai shrink-0" />
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
