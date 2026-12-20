import "server-only";
import { randomUUID } from "crypto";
import { prisma } from "./prisma";
import { decodeKeys } from "./gemini-server";
import {
  EMBEDDING_DIMENSIONS,
  embedText,
  formatVectorLiteral,
} from "./embeddings";
import { truncateRecallText } from "./chat-recall";
import type { RecallItem } from "./gemini/types";

export type EmbeddingSourceType =
  | "correction"
  | "flashcard"
  | "memory"
  | "self_story"
  | "summary";

export async function upsertUserEmbedding(args: {
  userId: string;
  sourceType: EmbeddingSourceType;
  sourceId: string;
  content: string;
  embedding: number[];
  personaId?: string | null;
  chatId?: string | null;
}) {
  const {
    userId,
    sourceType,
    sourceId,
    content,
    embedding,
    personaId = null,
    chatId = null,
  } = args;
  if (embedding.length !== EMBEDDING_DIMENSIONS) return;

  const vecLiteral = formatVectorLiteral(embedding);
  const id = randomUUID();
  const cleanContent = truncateRecallText(content, 500);

  await prisma.$executeRaw`
    INSERT INTO "UserEmbedding" ("id", "userId", "sourceType", "sourceId", "content", "embedding", "personaId", "chatId", "updatedAt")
    VALUES (${id}, ${userId}, ${sourceType}, ${sourceId}, ${cleanContent}, ${vecLiteral}::vector(768), ${personaId}, ${chatId}, NOW())
    ON CONFLICT ("userId", "sourceType", "sourceId")
    DO UPDATE SET
      "content" = EXCLUDED."content",
      "embedding" = EXCLUDED."embedding",
      "personaId" = EXCLUDED."personaId",
      "chatId" = EXCLUDED."chatId",
      "updatedAt" = NOW()
  `;
}

export async function deleteUserEmbedding(
  userId: string,
  sourceType: EmbeddingSourceType,
  sourceId: string
) {
  await prisma.userEmbedding.deleteMany({
    where: { userId, sourceType, sourceId },
  });
}

export async function indexTextWithStoredKey(args: {
  userId: string;
  geminiKeyEnc: string | null | undefined;
  sourceType: EmbeddingSourceType;
  sourceId: string;
  content: string;
  personaId?: string | null;
  chatId?: string | null;
}) {
  if (!args.geminiKeyEnc || !args.content.trim()) return;
  const keys = decodeKeys(args.geminiKeyEnc);
  for (const key of keys) {
    const vec = await embedText(args.content, key);
    if (vec) {
      await upsertUserEmbedding({
        userId: args.userId,
        sourceType: args.sourceType,
        sourceId: args.sourceId,
        content: args.content,
        embedding: vec,
        personaId: args.personaId,
        chatId: args.chatId,
      });
      return;
    }
  }
}

export async function searchUserEmbeddings(args: {
  userId: string;
  queryEmbedding: number[];
  chatId?: string | null;
  personaId?: string | null;
  limit?: number;
}): Promise<RecallItem[]> {
  const { userId, queryEmbedding, chatId = null, personaId = null, limit = 6 } = args;
  if (queryEmbedding.length !== EMBEDDING_DIMENSIONS) return [];

  const vecLiteral = formatVectorLiteral(queryEmbedding);

  const rows = await prisma.$queryRaw<
    { sourceType: string; content: string; chatId: string | null; similarity: number }[]
  >`
    SELECT
      "sourceType",
      "content",
      "chatId",
      (
        (1 - ("embedding" <=> ${vecLiteral}::vector(768)))
        + CASE WHEN ${chatId}::text IS NOT NULL AND "chatId" = ${chatId}::text THEN 0.08 ELSE 0 END
        + CASE WHEN ${personaId}::text IS NOT NULL AND "personaId" = ${personaId}::text THEN 0.05 ELSE 0 END
      ) AS "similarity"
    FROM "UserEmbedding"
    WHERE "userId" = ${userId}
      AND "embedding" IS NOT NULL
      AND (
        "sourceType" <> 'self_story'
        OR ${chatId}::text IS NULL
        OR "chatId" IS NULL
        OR "chatId" = ${chatId}::text
      )
    ORDER BY "similarity" DESC
    LIMIT ${limit}
  `;

  return rows
    .filter((r) => Number(r.similarity) > 0.35)
    .map((r) => ({
      sourceType: r.sourceType as RecallItem["sourceType"],
      content: truncateRecallText(r.content),
      score: Number(r.similarity),
    }));
}
