import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import {
  computeTurnOlderQuota,
  selectTurnReviewCards,
  type DuelDirection,
  type DuelProgressSnapshot,
} from "@/lib/duel/engine";
import { validateOneWord } from "@/lib/duel/queries";
import { generateDuelDistractors } from "@/lib/duel/distractors";

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { code } = await context.params;
  let body: { word?: unknown; words?: unknown[] };
  try {
    body = (await req.json()) as { word?: unknown; words?: unknown[] };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const word = validateOneWord(body.word ?? body.words?.[0]);
  if (!word) {
    return NextResponse.json(
      { error: "Provide a valid word (word and meaning required)." },
      { status: 400 }
    );
  }

  const match = await prisma.vocabDuelMatch.findUnique({
    where: { code },
    include: {
      entries: {
        include: { progress: true },
      },
      reviewLogs: {
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { entryId: true, userId: true, grade: true, createdAt: true },
      },
    },
  });

  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  if (match.playerAId !== user.id && match.playerBId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!match.playerBId) {
    return NextResponse.json(
      { error: "Waiting for a second player to join." },
      { status: 400 }
    );
  }
  if (match.currentTurnUserId !== user.id) {
    return NextResponse.json(
      { error: "It is not your turn right now." },
      { status: 409 }
    );
  }

  const allProgress: DuelProgressSnapshot[] = match.entries.flatMap((e) =>
    e.progress.map((p) => ({ ...p, direction: p.direction as DuelDirection }))
  );
  const friendTurns = match.entries
    .filter((e) => e.contributorId !== user.id)
    .map((e) => e.turnNumber);
  const latestFriendTurn = friendTurns.length > 0 ? Math.max(...friendTurns) : null;

  const maxOlder = computeTurnOlderQuota({
    reviewLogs: match.reviewLogs,
    entries: match.entries,
    userId: user.id,
    latestFriendTurn,
    since: match.updatedAt,
  });

  const pending = selectTurnReviewCards({
    entries: match.entries.map((e) => ({ ...e, distractors: null })),
    progressList: allProgress,
    userId: user.id,
    latestFriendTurn,
    maxOlder,
  });

  if (pending.length > 0) {
    return NextResponse.json(
      { error: "Complete and pass your turn's review cards before contributing." },
      { status: 400 }
    );
  }

  const nextTurn = match.turnNumber + 1;
  const nextPlayerId =
    user.id === match.playerAId ? match.playerBId : match.playerAId;
  const distractors = await generateDuelDistractors(word);

  // Atomic turn advancement + contribution check using turnNumber guard
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.vocabDuelMatch.updateMany({
      where: {
        id: match.id,
        turnNumber: match.turnNumber,
        currentTurnUserId: user.id,
      },
      data: {
        turnNumber: nextTurn,
        currentTurnUserId: nextPlayerId,
      },
    });
    if (updated.count === 0) return null;

    await tx.vocabDuelEntry.create({
      data: {
        matchId: match.id,
        turnNumber: nextTurn,
        contributorId: user.id,
        word: word.word,
        reading: word.reading ?? "",
        meaning: word.meaning,
        hint: word.hint ?? "",
        associationPrompt: word.associationPrompt ?? null,
        distractors: distractors ? JSON.stringify(distractors) : null,
      },
    });

    return { turnNumber: nextTurn };
  });

  if (!result) {
    return NextResponse.json(
      { error: "Turn already submitted. Refresh to see the latest state." },
      { status: 409 }
    );
  }

  return NextResponse.json({ ok: true, turnNumber: result.turnNumber });
}
