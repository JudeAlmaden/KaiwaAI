import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { generateDuelCode, validateOneWord } from "@/lib/duel/queries";
import { enabledDirectionsForEntry } from "@/lib/duel/engine";
import { generateDuelDistractors } from "@/lib/duel/distractors";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  const matches = await prisma.vocabDuelMatch.findMany({
    where: {
      OR: [{ playerAId: user.id }, { playerBId: user.id }],
    },
    orderBy: { updatedAt: "desc" },
    include: {
      playerA: { select: { id: true, name: true, avatarUrl: true } },
      playerB: { select: { id: true, name: true, avatarUrl: true } },
      entries: {
        select: {
          id: true,
          associationPrompt: true,
          progress: {
            where: { userId: user.id },
            select: { direction: true, nextReview: true },
          },
        },
      },
    },
  });

  const mapped = matches.map((m) => {
    const opponent = m.playerAId === user.id ? m.playerB : m.playerA;
    let dueCount = 0;
    let earliestFuture: Date | null = null;

    for (const e of m.entries) {
      const dirs = enabledDirectionsForEntry(e);
      let anyDue = false;
      for (const dir of dirs) {
        const p = e.progress.find((x) => x.direction === dir);
        if (!p || p.nextReview <= now) {
          anyDue = true;
        } else if (!earliestFuture || p.nextReview < earliestFuture) {
          earliestFuture = p.nextReview;
        }
      }
      if (anyDue) dueCount++;
    }

    const isMyTurn = m.currentTurnUserId === user.id;
    return {
      id: m.id,
      code: m.code,
      turnNumber: m.turnNumber,
      isMyTurn,
      waitingForJoin: !m.playerBId,
      opponentName: opponent?.name ?? null,
      opponentAvatarUrl: opponent?.avatarUrl ?? null,
      wordCount: m.entries.length,
      dueCount,
      nextDueAt: earliestFuture ? earliestFuture.toISOString() : null,
      updatedAt: m.updatedAt.toISOString(),
    };
  });

  const actionNeededCount = mapped.filter(
    (m) => !m.waitingForJoin && (m.isMyTurn || m.dueCount > 0)
  ).length;

  return NextResponse.json({
    matches: mapped,
    actionNeededCount,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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

  const [code, distractors] = await Promise.all([
    generateDuelCode(),
    generateDuelDistractors(word),
  ]);

  const match = await prisma.vocabDuelMatch.create({
    data: {
      code,
      playerAId: user.id,
      currentTurnUserId: null, // claimed by Player B on join
      turnNumber: 1,
      entries: {
        create: {
          turnNumber: 1,
          contributorId: user.id,
          word: word.word,
          reading: word.reading ?? "",
          meaning: word.meaning,
          hint: word.hint ?? "",
          associationPrompt: word.associationPrompt ?? null,
          distractors: distractors ? JSON.stringify(distractors) : null,
        },
      },
    },
    select: { id: true, code: true },
  });

  return NextResponse.json({ id: match.id, code: match.code });
}
