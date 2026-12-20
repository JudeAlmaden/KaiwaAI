import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-helpers";
import { EMBEDDING_DIMENSIONS } from "@/lib/embeddings";
import {
  upsertUserEmbedding,
  type EmbeddingSourceType,
} from "@/lib/embeddings.server";

const ALLOWED_SOURCE_TYPES: EmbeddingSourceType[] = [
  "correction",
  "flashcard",
  "memory",
  "self_story",
  "summary",
];

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: {
    sourceType?: string;
    sourceId?: string;
    content?: string;
    embedding?: number[];
    personaId?: string | null;
    chatId?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (
    !body.sourceType ||
    !ALLOWED_SOURCE_TYPES.includes(body.sourceType as EmbeddingSourceType)
  ) {
    return NextResponse.json({ error: "Invalid sourceType" }, { status: 400 });
  }
  if (typeof body.sourceId !== "string" || !body.sourceId.trim()) {
    return NextResponse.json({ error: "Invalid sourceId" }, { status: 400 });
  }
  if (typeof body.content !== "string" || !body.content.trim()) {
    return NextResponse.json({ error: "Invalid content" }, { status: 400 });
  }
  if (
    !Array.isArray(body.embedding) ||
    body.embedding.length !== EMBEDDING_DIMENSIONS
  ) {
    return NextResponse.json({ error: "Invalid embedding" }, { status: 400 });
  }

  await upsertUserEmbedding({
    userId: user.id,
    sourceType: body.sourceType as EmbeddingSourceType,
    sourceId: body.sourceId.trim(),
    content: body.content,
    embedding: body.embedding,
    personaId: typeof body.personaId === "string" ? body.personaId : null,
    chatId: typeof body.chatId === "string" ? body.chatId : null,
  });

  return NextResponse.json({ ok: true });
}
