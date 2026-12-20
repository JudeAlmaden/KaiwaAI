-- Enable pgvector extension (Supabase Postgres)
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE IF NOT EXISTS "UserEmbedding" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(768),
    "personaId" TEXT,
    "chatId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserEmbedding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UserEmbedding_userId_sourceType_sourceId_key" ON "UserEmbedding"("userId", "sourceType", "sourceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UserEmbedding_userId_idx" ON "UserEmbedding"("userId");

-- CreateIndex (HNSW cosine similarity)
CREATE INDEX IF NOT EXISTS "UserEmbedding_embedding_idx" ON "UserEmbedding" USING hnsw ("embedding" vector_cosine_ops);

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'UserEmbedding_userId_fkey'
    ) THEN
        ALTER TABLE "UserEmbedding" ADD CONSTRAINT "UserEmbedding_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
