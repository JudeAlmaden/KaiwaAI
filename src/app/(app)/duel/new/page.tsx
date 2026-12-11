"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react";
import PageHeader from "../../PageHeader";
import WordContributionBuilder from "@/components/duel/WordContributionBuilder";
import ShareDuelCard from "@/components/duel/ShareDuelCard";
import type { DuelWordInput } from "@/lib/duel/queries";

export default function NewDuelPage() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  async function handleCreate(word: DuelWordInput) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/duel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create duel");
        return;
      }
      setCreatedCode(data.code);
    } catch {
      setError("Network error while creating duel.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col pb-28 px-4 sm:px-8">
      <PageHeader
        title="Start Shared Vocab Duel"
        jp="新しいデュエル"
        subtitle="Pick your first Japanese word with a hint, then share the link."
        action={
          <Link
            href="/duel"
            className="inline-flex items-center gap-1 text-xs font-bold text-muted hover:text-foreground"
          >
            <ArrowLeft size={14} /> Back
          </Link>
        }
      />

      <div className="mx-auto w-full max-w-2xl mt-2 space-y-5">
        {createdCode ? (
          <div className="space-y-4">
            <ShareDuelCard
              code={createdCode}
              title="Duel Created! Send to Your Friend"
              message="I started a Shared Japanese Vocab Duel on KaiwaAI — guess my word and add one of yours!"
            />
            <Link
              href={`/duel/${createdCode}`}
              className="block w-full rounded-2xl border-2 border-border bg-card py-3 text-center text-sm font-bold text-foreground hover:border-indigo-ai"
            >
              Open Duel Room →
            </Link>
          </div>
        ) : (
          <WordContributionBuilder
            submitLabel="Create Duel & Get Share Link"
            submitting={submitting}
            error={error}
            onSubmit={handleCreate}
          />
        )}
      </div>
    </div>
  );
}
