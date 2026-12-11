import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import { clampMaxIntervalDays } from "@/lib/learning-config";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let rawDays = 30;
  try {
    const body = (await req.json()) as { maxIntervalDays?: number };
    if (typeof body.maxIntervalDays === "number" && Number.isFinite(body.maxIntervalDays)) {
      rawDays = body.maxIntervalDays;
    }
  } catch {
    // default 30
  }

  const maxDays = clampMaxIntervalDays(rawDays);
  const cutoff = new Date(Date.now() + maxDays * DAY_MS);

  const [vocabRes, kanjiRes] = await Promise.all([
    prisma.userFlashcard.updateMany({
      where: {
        userId: user.id,
        nextReview: { gt: cutoff },
      },
      data: {
        nextReview: cutoff,
        interval: maxDays,
        stability: maxDays,
      },
    }),
    prisma.userKanji.updateMany({
      where: {
        userId: user.id,
        nextReview: { gt: cutoff },
      },
      data: {
        nextReview: cutoff,
        interval: maxDays,
        stability: maxDays,
      },
    }),
  ]);

  return NextResponse.json({
    clampedVocab: vocabRes.count,
    clampedKanji: kanjiRes.count,
    maxIntervalDays: maxDays,
  });
}
