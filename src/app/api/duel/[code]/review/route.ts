import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import {
  correctAnswerForDirection,
  DUEL_DIRECTIONS,
  scheduleDuelCard,
  type DuelDirection,
} from "@/lib/duel/engine";
import type { ReviewGrade } from "@/lib/fsrs/scheduler";

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { code } = await context.params;
  const match = await prisma.vocabDuelMatch.findUnique({
    where: { code },
    select: { id: true, playerAId: true, playerBId: true },
  });
  if (!match) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  if (match.playerAId !== user.id && match.playerBId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { entryId?: string; direction?: string; chosenChoice?: string; usedHint?: boolean };
  try {
    body = (await req.json()) as {
      entryId?: string;
      direction?: string;
      chosenChoice?: string;
      usedHint?: boolean;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const entryId = body.entryId;
  const direction = body.direction as DuelDirection;
  const chosenChoice = typeof body.chosenChoice === "string" ? body.chosenChoice.trim() : "";

  if (!entryId || !DUEL_DIRECTIONS.includes(direction) || !chosenChoice) {
    return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
  }

  const entry = await prisma.vocabDuelEntry.findFirst({
    where: { id: entryId, matchId: match.id },
    select: {
      id: true,
      word: true,
      reading: true,
      meaning: true,
      associationPrompt: true,
    },
  });
  if (!entry) {
    return NextResponse.json({ error: "Entry not found in match" }, { status: 404 });
  }
  if (direction === "assoc_to_ja" && !entry.associationPrompt) {
    return NextResponse.json(
      { error: "Association direction is not enabled for this card" },
      { status: 400 }
    );
  }

  const correctAnswer = correctAnswerForDirection(entry, direction);
  const correct = chosenChoice === correctAnswer;
  // Server-assigned FSRS grade prevents self-grade cheating: Good (2) on right, Again (0) on wrong.
  const grade: ReviewGrade = correct ? 2 : 0;

  const existing = await prisma.vocabDuelProgress.findUnique({
    where: {
      entryId_userId_direction: {
        entryId,
        userId: user.id,
        direction,
      },
    },
  });

  const scheduled = scheduleDuelCard({
    progress: existing
      ? { ...existing, direction: existing.direction as DuelDirection }
      : null,
    grade,
    usedHint: Boolean(body.usedHint),
  });

  await prisma.$transaction([
    prisma.vocabDuelProgress.upsert({
      where: {
        entryId_userId_direction: {
          entryId,
          userId: user.id,
          direction,
        },
      },
      create: {
        entryId,
        userId: user.id,
        direction,
        ...scheduled.nextState,
        pointsEarned: scheduled.pointsAwarded,
        correctCount: correct ? 1 : 0,
      },
      update: {
        ...scheduled.nextState,
        pointsEarned: { increment: scheduled.pointsAwarded },
        correctCount: correct ? { increment: 1 } : undefined,
      },
    }),
    prisma.vocabDuelReviewLog.create({
      data: {
        matchId: match.id,
        entryId,
        userId: user.id,
        direction,
        grade,
        retrievabilityBefore: scheduled.retrievabilityBefore,
        pointsAwarded: scheduled.pointsAwarded,
      },
    }),
  ]);

  return NextResponse.json({
    correct,
    correctAnswer,
    pointsAwarded: scheduled.pointsAwarded,
    retrievabilityBefore: scheduled.retrievabilityBefore,
    nextReview: scheduled.nextState.nextReview.toISOString(),
  });
}
