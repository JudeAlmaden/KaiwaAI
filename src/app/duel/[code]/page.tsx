import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth-helpers";
import { loadMatchSummaryForMetadata } from "@/lib/duel/queries";
import DuelWorkspace from "./DuelWorkspace";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const summary = await loadMatchSummaryForMetadata(code);

  if (!summary) {
    return {
      title: "Shared Vocabulary Duel · KaiwaAI",
      description: "Build a shared Japanese vocabulary deck with a friend, +1 word per turn.",
    };
  }

  const playerA = summary.playerA.name ?? "A friend";
  const words = summary._count.entries;
  const title = summary.playerB
    ? `${playerA} vs ${summary.playerB.name ?? "Friend"} — Turn ${summary.turnNumber} (${words} words)`
    : `${playerA} invited you to a Shared Vocab Duel!`;

  return {
    title,
    description: `Review ${words} shared Japanese words with FSRS and add +1 new word on KaiwaAI.`,
    openGraph: {
      title,
      description: `Turn ${summary.turnNumber} · ${words} shared Japanese words. Tap to review and pass the turn back!`,
      type: "website",
    },
  };
}

export default async function DuelMatchPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const user = await getCurrentUser();

  if (!user) {
    const summary = await loadMatchSummaryForMetadata(code);
    if (!summary) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
          <h1 className="font-display text-2xl font-bold">Duel Not Found</h1>
          <p className="mt-2 text-sm text-muted">This match link does not exist or has expired.</p>
          <Link
            href="/home"
            className="mt-5 rounded-2xl bg-indigo-ai px-5 py-2.5 text-sm font-bold text-white"
          >
            Go Home
          </Link>
        </div>
      );
    }

    const nextPath = encodeURIComponent(`/duel/${code}`);
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-indigo-ai/10 via-background to-background p-6 text-center">
        <div className="w-full max-w-md rounded-3xl border-2 border-border bg-card p-6 shadow-xl space-y-4">
          <span className="inline-block rounded-full bg-indigo-ai/10 px-3 py-1 text-xs font-extrabold text-indigo-ai">
            Shared Vocabulary Duel
          </span>
          <h1 className="font-display text-2xl font-bold text-foreground">
            {summary.playerA.name ?? "Your friend"} challenged you!
          </h1>
          <p className="text-sm text-muted">
            Sign in or create a free KaiwaAI account to track your FSRS mastery, review{" "}
            <strong>{summary._count.entries} shared words</strong>, and add +1 of your own.
          </p>
          <div className="grid gap-2.5 pt-2 sm:grid-cols-2">
            <Link
              href={`/login?next=${nextPath}`}
              className="rounded-2xl bg-indigo-ai py-3 text-sm font-extrabold text-white shadow-sm hover:brightness-105"
            >
              Sign In
            </Link>
            <Link
              href={`/register?next=${nextPath}`}
              className="rounded-2xl border-2 border-border bg-background py-3 text-sm font-extrabold text-foreground hover:border-indigo-ai"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <DuelWorkspace code={code} />;
}
