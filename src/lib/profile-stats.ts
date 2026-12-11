import { prisma } from "@/lib/prisma";

export type UserProfileStats = {
  vocabTotal: number;
  vocabKnown: number;
  kanjiCount: number;
  duelCount: number;
  duelPoints: number;
};

export async function loadUserProfileStats(userId: string): Promise<UserProfileStats> {
  const [vocabTotal, vocabKnown, kanjiCount, duelCount, duelPointsAgg] = await Promise.all([
    prisma.userFlashcard.count({ where: { userId } }),
    prisma.userFlashcard.count({ where: { userId, status: "known" } }),
    prisma.userKanji.count({ where: { userId } }),
    prisma.vocabDuelMatch.count({
      where: { OR: [{ playerAId: userId }, { playerBId: userId }] },
    }),
    prisma.vocabDuelProgress.aggregate({
      where: { userId },
      _sum: { pointsEarned: true },
    }),
  ]);

  return {
    vocabTotal,
    vocabKnown,
    kanjiCount,
    duelCount,
    duelPoints: duelPointsAgg._sum.pointsEarned ?? 0,
  };
}
