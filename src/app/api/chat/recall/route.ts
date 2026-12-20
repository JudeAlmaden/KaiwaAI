import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-helpers";
import {
  extractRecallTerms,
  rankRecallItems,
  scoreRecallMatch,
  truncateRecallText,
} from "@/lib/chat-recall";
import { EMBEDDING_DIMENSIONS, embedText } from "@/lib/embeddings";
import { decodeKeys } from "@/lib/gemini-server";
import { searchUserEmbeddings } from "@/lib/embeddings.server";
import type { RecallItem } from "@/lib/gemini/types";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: {
    message?: string;
    personaId?: string | null;
    chatId?: string | null;
    queryEmbedding?: number[] | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const message = (body.message ?? "").trim();
  if (!message) return NextResponse.json({ items: [] });

  const chatId = typeof body.chatId === "string" && body.chatId ? body.chatId : null;
  const personaId =
    typeof body.personaId === "string" && body.personaId ? body.personaId : null;

  // Phase 2: Vector search (pgvector) when queryEmbedding or stored server key is available
  let queryVec: number[] | null =
    Array.isArray(body.queryEmbedding) &&
    body.queryEmbedding.length === EMBEDDING_DIMENSIONS
      ? body.queryEmbedding
      : null;

  if (!queryVec && user.geminiKeyEnc) {
    const keys = decodeKeys(user.geminiKeyEnc);
    if (keys[0]) {
      queryVec = await embedText(message, keys[0]);
    }
  }

  if (queryVec) {
    try {
      const vectorItems = await searchUserEmbeddings({
        userId: user.id,
        queryEmbedding: queryVec,
        chatId,
        personaId,
        limit: 6,
      });
      if (vectorItems.length > 0) {
        return NextResponse.json({ items: vectorItems, mode: "vector" });
      }
    } catch {
      // Fall through to keyword search if pgvector query fails
    }
  }

  // Phase 1 fallback: Postgres keyword search
  const terms = extractRecallTerms(message);
  if (terms.length === 0) return NextResponse.json({ items: [] });

  const contentOr = terms.map((t) => ({
    content: { contains: t, mode: "insensitive" as const },
  }));

  const [memories, flashcards, corrections, summaries] = await Promise.all([
    prisma.memory.findMany({
      where: {
        userId: user.id,
        supersededById: null,
        OR: contentOr,
      },
      orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
      take: 15,
      select: {
        content: true,
        category: true,
        chatId: true,
        personaId: true,
      },
    }),
    prisma.userFlashcard.findMany({
      where: {
        userId: user.id,
        OR: [
          ...terms.map((t) => ({
            note: { contains: t, mode: "insensitive" as const },
          })),
          ...terms.map((t) => ({
            word: {
              OR: [
                { dictionary: { contains: t, mode: "insensitive" as const } },
                { reading: { contains: t, mode: "insensitive" as const } },
                { meanings: { contains: t, mode: "insensitive" as const } },
              ],
            },
          })),
          ...terms.map((t) => ({
            phrase: {
              OR: [
                { text: { contains: t, mode: "insensitive" as const } },
                { reading: { contains: t, mode: "insensitive" as const } },
                { meanings: { contains: t, mode: "insensitive" as const } },
              ],
            },
          })),
        ],
      },
      take: 10,
      include: { word: true, phrase: true },
    }),
    prisma.message.findMany({
      where: {
        senderUserId: user.id,
        userCorrection: { not: null },
        OR: [
          ...contentOr,
          ...terms.map((t) => ({
            userCorrection: { contains: t, mode: "insensitive" as const },
          })),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { content: true, userCorrection: true, chatId: true },
    }),
    prisma.chat.findMany({
      where: {
        summary: { not: null },
        members: { some: { userId: user.id, kind: "user", status: "accepted" } },
        OR: terms.map((t) => ({
          summary: { contains: t, mode: "insensitive" as const },
        })),
      },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: { id: true, summary: true },
    }),
  ]);

  const candidates: RecallItem[] = [];

  for (const m of memories) {
    const isSelfStory = m.category === "self_story";
    // Keep self_story scoped to the current chat when chatId is known
    if (isSelfStory && chatId && m.chatId && m.chatId !== chatId) continue;

    const boost =
      (chatId && m.chatId === chatId ? 0.25 : 0) +
      (personaId && m.personaId === personaId ? 0.15 : 0);

    candidates.push({
      sourceType: isSelfStory ? "self_story" : "memory",
      content: truncateRecallText(m.content),
      score: scoreRecallMatch(m.content, terms, boost),
    });
  }

  for (const c of flashcards) {
    const surface = c.phrase?.text || c.word?.dictionary || "";
    const reading = c.phrase?.reading || c.word?.reading || "";
    const meaning = c.phrase?.meanings || c.word?.meanings || "";
    const label = `Saved word: ${surface}${reading ? ` (${reading})` : ""} — ${meaning}${c.note ? ` (${c.note})` : ""}`;
    candidates.push({
      sourceType: "flashcard",
      content: truncateRecallText(label),
      score: scoreRecallMatch(`${surface} ${reading} ${meaning} ${c.note ?? ""}`, terms, 0.1),
    });
  }

  for (const row of corrections) {
    if (!row.userCorrection) continue;
    let explanation = "";
    let corrected = "";
    try {
      const parsed = JSON.parse(row.userCorrection) as {
        explanation?: string;
        corrected?: string;
      };
      explanation = parsed.explanation ?? "";
      corrected = parsed.corrected ?? "";
    } catch {
      continue;
    }
    if (!explanation) continue;
    const text = `User wrote "${row.content}"${corrected ? ` → "${corrected}"` : ""}: ${explanation}`;
    const boost = chatId && row.chatId === chatId ? 0.15 : 0;
    candidates.push({
      sourceType: "correction",
      content: truncateRecallText(text),
      score: scoreRecallMatch(`${row.content} ${corrected} ${explanation}`, terms, boost),
    });
  }

  for (const s of summaries) {
    if (!s.summary || (chatId && s.id === chatId)) continue;
    candidates.push({
      sourceType: "summary",
      content: truncateRecallText(s.summary),
      score: scoreRecallMatch(s.summary, terms),
    });
  }

  return NextResponse.json({ items: rankRecallItems(candidates, 6) });
}
