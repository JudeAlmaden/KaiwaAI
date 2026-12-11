import { randomBytes, randomInt } from "crypto";
import { prisma } from "@/lib/prisma";
import {
  buildMultipleChoiceOptions,
  computeTurnOlderQuota,
  deriveMasteryLevel,
  enabledDirectionsForEntry,
  normalizePos,
  selectTurnReviewCards,
  TURN_MAX_OLDER_CARDS,
  type DuelDirection,
  type DuelPos,
  type DuelProgressSnapshot,
} from "./engine";
import { parseDuelDistractors } from "./distractors";

export type DuelWordInput = {
  word: string;
  reading?: string;
  meaning: string;
  hint?: string;
  associationPrompt?: string | null;
};

export function validateOneWord(raw: unknown): DuelWordInput | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const w = String(obj.word ?? "").trim();
  const m = String(obj.meaning ?? "").trim();
  if (!w || !m) return null;
  const r = String(obj.reading ?? "").trim();
  const h = String(obj.hint ?? "").trim();
  const assocRaw = obj.associationPrompt;
  const assoc =
    typeof assocRaw === "string" && assocRaw.trim().length > 0
      ? assocRaw.trim()
      : null;
  return {
    word: w.slice(0, 120),
    reading: r.slice(0, 120),
    meaning: m.slice(0, 240),
    hint: h.slice(0, 240),
    associationPrompt: assoc ? assoc.slice(0, 240) : null,
  };
}

export async function generateDuelCode(): Promise<string> {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  for (let attempt = 0; attempt < 10; attempt++) {
    let code = "";
    for (let i = 0; i < 8; i++) {
      code += chars[randomInt(chars.length)];
    }
    const exists = await prisma.vocabDuelMatch.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!exists) return code;
  }
  return randomBytes(6).toString("hex");
}

export async function loadMatchSummaryForMetadata(code: string) {
  return prisma.vocabDuelMatch.findUnique({
    where: { code },
    select: {
      code: true,
      turnNumber: true,
      playerA: { select: { name: true } },
      playerB: { select: { name: true } },
      _count: { select: { entries: true } },
    },
  });
}

function summarizePlayerStats(
  userId: string,
  entries: { id: string; associationPrompt: string | null }[],
  progressRows: DuelProgressSnapshot[],
  reviewDates: Date[],
  now: Date
) {
  const byEntry = new Map<string, Map<DuelDirection, DuelProgressSnapshot>>();
  let totalPoints = 0;
  let dueCount = 0;

  for (const p of progressRows) {
    if (p.userId !== userId) continue;
    totalPoints += p.pointsEarned;
    let dirMap = byEntry.get(p.entryId);
    if (!dirMap) {
      dirMap = new Map();
      byEntry.set(p.entryId, dirMap);
    }
    dirMap.set(p.direction, p);
  }

  let masteredWords = 0;
  let learningWords = 0;
  let recognitionMastered = 0;
  let productionMastered = 0;

  for (const e of entries) {
    const dirMap = byEntry.get(e.id);
    const enabled = enabledDirectionsForEntry(e);
    let allStrong = true;
    let anyStarted = false;
    let anyDue = false;

    for (const dir of enabled) {
      const p = dirMap?.get(dir) ?? null;
      const lvl = deriveMasteryLevel(p);
      if (lvl !== "New") anyStarted = true;
      if (lvl !== "Mastered" && lvl !== "Strong") allStrong = false;
      if (!p || new Date(p.nextReview) <= now) anyDue = true;
      if (dir === "ja_to_en" && (lvl === "Strong" || lvl === "Mastered")) {
        recognitionMastered++;
      }
      if (dir === "en_to_ja" && (lvl === "Strong" || lvl === "Mastered")) {
        productionMastered++;
      }
    }

    if (anyDue) dueCount++;
    if (allStrong && anyStarted) masteredWords++;
    else if (anyStarted) learningWords++;
  }

  // Consecutive days with at least one review in this match
  const dayKeys = new Set(reviewDates.map((d) => d.toISOString().slice(0, 10)));
  let streak = 0;
  const cursor = new Date(now);
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (dayKeys.has(key)) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else if (streak === 0) {
      // Allow streak to start from yesterday if user hasn't reviewed today yet
      cursor.setUTCDate(cursor.getUTCDate() - 1);
      const yKey = cursor.toISOString().slice(0, 10);
      if (dayKeys.has(yKey)) {
        streak++;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      } else {
        break;
      }
    } else {
      break;
    }
  }

  return {
    totalPoints,
    masteredWords,
    learningWords,
    dueCount,
    streak,
    recognitionMastered,
    productionMastered,
  };
}

export async function loadDuelState(code: string, viewerId: string) {
  let match = await prisma.vocabDuelMatch.findUnique({
    where: { code },
    include: {
      playerA: { select: { id: true, name: true, avatarUrl: true } },
      playerB: { select: { id: true, name: true, avatarUrl: true } },
      entries: {
        orderBy: [{ turnNumber: "desc" }, { createdAt: "asc" }],
        include: {
          contributor: { select: { id: true, name: true } },
          progress: true,
        },
      },
      reviewLogs: {
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          user: { select: { id: true, name: true } },
          entry: { select: { word: true, reading: true } },
        },
      },
    },
  });

  if (!match) return { status: "not_found" as const };

  // Atomically auto-claim Player B slot if empty and viewer is not Player A
  if (!match.playerBId && match.playerAId !== viewerId) {
    const claimed = await prisma.vocabDuelMatch.updateMany({
      where: {
        id: match.id,
        playerBId: null,
        playerAId: { not: viewerId },
      },
      data: {
        playerBId: viewerId,
        currentTurnUserId: match.currentTurnUserId ?? viewerId,
      },
    });
    if (claimed.count > 0 || !match.playerBId) {
      match = (await prisma.vocabDuelMatch.findUnique({
        where: { code },
        include: {
          playerA: { select: { id: true, name: true, avatarUrl: true } },
          playerB: { select: { id: true, name: true, avatarUrl: true } },
          entries: {
            orderBy: [{ turnNumber: "desc" }, { createdAt: "asc" }],
            include: {
              contributor: { select: { id: true, name: true } },
              progress: true,
            },
          },
          reviewLogs: {
            orderBy: { createdAt: "desc" },
            take: 40,
            include: {
              user: { select: { id: true, name: true } },
              entry: { select: { word: true, reading: true } },
            },
          },
        },
      }))!;
    }
  }

  if (match.playerAId !== viewerId && match.playerBId !== viewerId) {
    return { status: "full" as const };
  }

  const now = new Date();
  const isPlayerA = match.playerAId === viewerId;
  const opponent = isPlayerA ? match.playerB : match.playerA;
  const isMyTurn = match.currentTurnUserId === viewerId;

  const allProgress: DuelProgressSnapshot[] = match.entries.flatMap((e) =>
    e.progress.map((p) => ({
      ...p,
      direction: p.direction as DuelDirection,
    }))
  );

  // Latest turn contributed by the opponent
  const friendTurns = match.entries
    .filter((e) => e.contributorId !== viewerId)
    .map((e) => e.turnNumber);
  const latestFriendTurn = friendTurns.length > 0 ? Math.max(...friendTurns) : null;

  const maxOlder = isMyTurn
    ? computeTurnOlderQuota({
        reviewLogs: match.reviewLogs,
        entries: match.entries,
        userId: viewerId,
        latestFriendTurn,
        since: match.updatedAt,
      })
    : TURN_MAX_OLDER_CARDS;

  const reviewCards = selectTurnReviewCards({
    entries: match.entries.map((e) => ({
      ...e,
      distractors: parseDuelDistractors(e.distractors),
    })),
    progressList: allProgress,
    userId: viewerId,
    latestFriendTurn: isMyTurn ? latestFriendTurn : null,
    maxOlder,
    now,
  });

  const requiredNewRemaining = reviewCards.filter((c) => c.isNewContribution).length;
  const deckLocked = reviewCards.length > 0;
  const queuedEntryIds = new Set(reviewCards.map((c) => c.entry.id));

  // Resolve POS for shared entries + fetch common same-POS dictionary words for 6-choice distractors.
  const entryWords = match.entries.map((e) => e.word);
  const [matchedWords, dictPoolRows] = await Promise.all([
    entryWords.length > 0
      ? prisma.word.findMany({
          where: { dictionary: { in: entryWords } },
          select: { dictionary: true, partOfSpeech: true },
        })
      : Promise.resolve([]),
    prisma.word.findMany({
      where: { frequency: { not: null } },
      orderBy: { frequency: "asc" },
      take: 80,
      select: { dictionary: true, reading: true, meanings: true, partOfSpeech: true },
    }),
  ]);

  const rawPosByWord = new Map(matchedWords.map((w) => [w.dictionary, w.partOfSpeech]));
  const posByEntryId = new Map<string, DuelPos>();
  for (const e of match.entries) {
    posByEntryId.set(e.id, normalizePos(rawPosByWord.get(e.word), e.word, e.meaning));
  }

  const extraDictPool: { word: string; reading: string; meaning: string; pos: DuelPos }[] = [];
  for (const row of dictPoolRows) {
    let firstMeaning = "";
    try {
      const arr = JSON.parse(row.meanings) as string[];
      if (Array.isArray(arr) && arr.length > 0) firstMeaning = String(arr[0]);
    } catch {
      firstMeaning = row.meanings;
    }
    // Strip semicolon-separated example sentences / extra glosses
    firstMeaning = firstMeaning.split(";")[0]?.trim() ?? "";
    if (!firstMeaning || /[\u3040-\u30ff\u4e00-\u9faf]/.test(firstMeaning)) continue;
    extraDictPool.push({
      word: row.dictionary,
      reading: row.reading,
      meaning: firstMeaning,
      pos: normalizePos(row.partOfSpeech, row.dictionary, firstMeaning),
    });
  }

  const viewerLogs = match.reviewLogs.filter((l) => l.userId === viewerId).map((l) => l.createdAt);
  const opponentLogs = opponent
    ? match.reviewLogs.filter((l) => l.userId === opponent.id).map((l) => l.createdAt)
    : [];

  const myStats = summarizePlayerStats(viewerId, match.entries, allProgress, viewerLogs, now);
  const friendStats = opponent
    ? summarizePlayerStats(opponent.id, match.entries, allProgress, opponentLogs, now)
    : null;

  // Words mastered by both players
  let masteredTogether = 0;
  if (opponent) {
    for (const e of match.entries) {
      const enabled = enabledDirectionsForEntry(e);
      const myOk = enabled.every((d) => {
        const p = e.progress.find((x) => x.userId === viewerId && x.direction === d);
        const lvl = deriveMasteryLevel(p ?? null);
        return lvl === "Strong" || lvl === "Mastered";
      });
      const friendOk = enabled.every((d) => {
        const p = e.progress.find((x) => x.userId === opponent.id && x.direction === d);
        const lvl = deriveMasteryLevel(p ?? null);
        return lvl === "Strong" || lvl === "Mastered";
      });
      if (myOk && friendOk) masteredTogether++;
    }
  }

  const newCard = isMyTurn ? reviewCards.find((c) => c.isNewContribution) : undefined;
  const newWordToLearn = newCard
    ? {
        entryId: newCard.entry.id,
        word: newCard.entry.word,
        reading: newCard.entry.reading,
        meaning: newCard.entry.meaning,
        hint: newCard.entry.hint,
        contributorName:
          match.entries.find((e) => e.id === newCard.entry.id)?.contributor.name ?? "Friend",
      }
    : null;

  const friendSummary = opponent
    ? match.reviewLogs
        .filter((l) => l.userId === opponent.id)
        .slice(0, 7)
        .map((l) => ({
          word: l.entry.word,
          reading: l.entry.reading,
          correct: l.grade >= 2,
          pointsAwarded: l.pointsAwarded,
        }))
    : [];

  return {
    status: "ok" as const,
    match: {
      id: match.id,
      code: match.code,
      turnNumber: match.turnNumber,
      isMyTurn,
      waitingForJoin: !match.playerBId,
      canSubmitTurn: isMyTurn && reviewCards.length === 0,
      requiredNewRemaining,
      deckLocked,
      newWordToLearn,
      friendSummary,
      nextDueAt:
        allProgress
          .filter((p) => p.userId === viewerId && new Date(p.nextReview) > now)
          .sort((a, b) => new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime())[0]
          ?.nextReview.toISOString() ?? null,
      me: isPlayerA ? match.playerA : match.playerB!,
      friend: opponent,
      myStats,
      friendStats,
      sharedStats: {
        totalWords: match.entries.length,
        completedTurns: Math.max(0, match.turnNumber - 1),
        masteredTogether,
      },
      reviewQueue: reviewCards.map((c) => {
        const contrib = match.entries.find((e) => e.id === c.entry.id)?.contributor.name ?? "Friend";
        const prompt =
          c.direction === "ja_to_en"
            ? c.entry.word
            : c.direction === "en_to_ja"
              ? c.entry.meaning
              : c.entry.associationPrompt ?? c.entry.meaning;
        return {
          entryId: c.entry.id,
          prompt,
          reading: c.direction === "ja_to_en" ? c.entry.reading : "",
          speakWord: c.direction === "ja_to_en" ? c.entry.word : null,
          contributorName: contrib,
          hint: c.entry.hint,
          direction: c.direction,
          isNewContribution: c.isNewContribution,
          retrievabilityBefore: c.retrievability,
          choices: buildMultipleChoiceOptions(c.entry, c.direction, match.entries, {
            targetPos: posByEntryId.get(c.entry.id),
            posByEntryId,
            extraDictPool,
            choiceCount: 6,
            repetitions: c.progress?.repetitions ?? 0,
            lapses: c.progress?.lapses ?? 0,
          }),
        };
      }),
      entries: deckLocked
        ? match.entries.map((e) => {
            const hide = queuedEntryIds.has(e.id);
            const enabled = enabledDirectionsForEntry(e);
            const myDirProgress = enabled.map((d) => {
              const p = e.progress.find((x) => x.userId === viewerId && x.direction === d);
              return {
                direction: d,
                mastery: deriveMasteryLevel(p ?? null),
                nextReview: p?.nextReview.toISOString() ?? null,
                stability: p?.stability ?? 0,
                repetitions: p?.repetitions ?? 0,
                pointsEarned: p?.pointsEarned ?? 0,
              };
            });
            const anyDue = myDirProgress.some(
              (dp) => !dp.nextReview || new Date(dp.nextReview) <= now
            );
            return {
              id: e.id,
              turnNumber: e.turnNumber,
              contributorId: e.contributorId,
              contributorName: e.contributor.name ?? "Player",
              isMine: e.contributorId === viewerId,
              word: hide ? "•••" : e.word,
              reading: hide ? "" : e.reading,
              meaning: hide ? "Finish review to unlock" : e.meaning,
              hint: e.hint,
              associationPrompt: e.associationPrompt,
              anyDue,
              directions: myDirProgress,
              createdAt: e.createdAt.toISOString(),
            };
          })
        : match.entries.map((e) => {
        const enabled = enabledDirectionsForEntry(e);
        const myDirProgress = enabled.map((d) => {
          const p = e.progress.find((x) => x.userId === viewerId && x.direction === d);
          return {
            direction: d,
            mastery: deriveMasteryLevel(p ?? null),
            nextReview: p?.nextReview.toISOString() ?? null,
            stability: p?.stability ?? 0,
            repetitions: p?.repetitions ?? 0,
            pointsEarned: p?.pointsEarned ?? 0,
          };
        });
        const anyDue = myDirProgress.some(
          (dp) => !dp.nextReview || new Date(dp.nextReview) <= now
        );
        return {
          id: e.id,
          turnNumber: e.turnNumber,
          contributorId: e.contributorId,
          contributorName: e.contributor.name ?? "Player",
          isMine: e.contributorId === viewerId,
          word: e.word,
          reading: e.reading,
          meaning: e.meaning,
          hint: e.hint,
          associationPrompt: e.associationPrompt,
          anyDue,
          directions: myDirProgress,
          createdAt: e.createdAt.toISOString(),
        };
      }),
      activity: match.reviewLogs.map((l) => ({
        id: l.id,
        userName: l.user.name ?? "Player",
        isMine: l.userId === viewerId,
        word: l.entry.word,
        reading: l.entry.reading,
        direction: l.direction,
        grade: l.grade,
        pointsAwarded: l.pointsAwarded,
        createdAt: l.createdAt.toISOString(),
      })),
    },
  };
}
