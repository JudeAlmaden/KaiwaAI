-- CreateTable
CREATE TABLE "VocabDuelMatch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "playerAId" TEXT NOT NULL,
    "playerBId" TEXT,
    "currentTurnUserId" TEXT,
    "turnNumber" INTEGER NOT NULL DEFAULT 1,
    "lastNotifiedTurn" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VocabDuelMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VocabDuelEntry" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "turnNumber" INTEGER NOT NULL,
    "contributorId" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "reading" TEXT NOT NULL DEFAULT '',
    "meaning" TEXT NOT NULL,
    "hint" TEXT NOT NULL DEFAULT '',
    "associationPrompt" TEXT,
    "distractors" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VocabDuelEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VocabDuelProgress" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "retrievability" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "interval" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'new',
    "nextReview" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMP(3),
    "pointsEarned" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VocabDuelProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VocabDuelReviewLog" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "retrievabilityBefore" DOUBLE PRECISION NOT NULL,
    "pointsAwarded" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VocabDuelReviewLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VocabDuelMatch_code_key" ON "VocabDuelMatch"("code");

-- CreateIndex
CREATE INDEX "VocabDuelMatch_playerAId_idx" ON "VocabDuelMatch"("playerAId");

-- CreateIndex
CREATE INDEX "VocabDuelMatch_playerBId_idx" ON "VocabDuelMatch"("playerBId");

-- CreateIndex
CREATE INDEX "VocabDuelEntry_matchId_turnNumber_idx" ON "VocabDuelEntry"("matchId", "turnNumber");

-- CreateIndex
CREATE INDEX "VocabDuelProgress_userId_nextReview_idx" ON "VocabDuelProgress"("userId", "nextReview");

-- CreateIndex
CREATE UNIQUE INDEX "VocabDuelProgress_entryId_userId_direction_key" ON "VocabDuelProgress"("entryId", "userId", "direction");

-- CreateIndex
CREATE INDEX "VocabDuelReviewLog_matchId_createdAt_idx" ON "VocabDuelReviewLog"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "VocabDuelReviewLog_userId_createdAt_idx" ON "VocabDuelReviewLog"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "VocabDuelMatch" ADD CONSTRAINT "VocabDuelMatch_playerAId_fkey" FOREIGN KEY ("playerAId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelMatch" ADD CONSTRAINT "VocabDuelMatch_playerBId_fkey" FOREIGN KEY ("playerBId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelEntry" ADD CONSTRAINT "VocabDuelEntry_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "VocabDuelMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelEntry" ADD CONSTRAINT "VocabDuelEntry_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelProgress" ADD CONSTRAINT "VocabDuelProgress_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "VocabDuelEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelProgress" ADD CONSTRAINT "VocabDuelProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelReviewLog" ADD CONSTRAINT "VocabDuelReviewLog_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "VocabDuelMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelReviewLog" ADD CONSTRAINT "VocabDuelReviewLog_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "VocabDuelEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VocabDuelReviewLog" ADD CONSTRAINT "VocabDuelReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

