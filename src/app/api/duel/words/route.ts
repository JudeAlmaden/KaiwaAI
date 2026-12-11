import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);
  const PAGE_SIZE = 30;

  const [words, userCards] = await Promise.all([
    prisma.word.findMany({
      where: q
        ? {
            OR: [
              { dictionary: { contains: q, mode: "insensitive" } },
              { reading: { contains: q, mode: "insensitive" } },
              { meanings: { contains: q, mode: "insensitive" } },
            ],
          }
        : { frequency: { not: null } },
      orderBy: [{ frequency: "asc" }, { id: "asc" }],
      skip: offset,
      take: PAGE_SIZE,
      select: {
        id: true,
        dictionary: true,
        reading: true,
        meanings: true,
        partOfSpeech: true,
      },
    }),
    prisma.userFlashcard.findMany({
      where: { userId: user.id, wordId: { not: null } },
      select: { wordId: true },
    }),
  ]);

  const savedWordIds = new Set(userCards.map((c) => c.wordId));

  const results = words.map((w) => {
    let meaning = "";
    try {
      const arr = JSON.parse(w.meanings) as string[];
      if (Array.isArray(arr) && arr.length > 0) meaning = arr.slice(0, 2).join("; ");
    } catch {
      meaning = w.meanings;
    }
    return {
      wordId: w.id,
      word: w.dictionary,
      reading: w.reading,
      meaning,
      pos: w.partOfSpeech,
      inMyVocab: savedWordIds.has(w.id),
    };
  });

  return NextResponse.json({
    words: results,
    hasMore: words.length === PAGE_SIZE,
  });
}
