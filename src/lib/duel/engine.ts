import {
  createScheduler,
  type ReviewGrade,
} from "@/lib/fsrs/scheduler";
import { DEFAULT_FSRS_PARAMETERS } from "@/lib/fsrs/config";

export const DUEL_DIRECTIONS = ["ja_to_en", "en_to_ja", "assoc_to_ja"] as const;
export type DuelDirection = (typeof DUEL_DIRECTIONS)[number];

export type DuelMasteryLevel = "New" | "Learning" | "Familiar" | "Strong" | "Mastered";

export const BASE_POINTS_BY_GRADE: Record<ReviewGrade, number> = {
  0: 0,
  1: 5,
  2: 10,
  3: 12,
};

export type DuelProgressSnapshot = {
  entryId: string;
  userId: string;
  direction: DuelDirection;
  difficulty: number;
  stability: number;
  retrievability: number;
  interval: number;
  repetitions: number;
  lapses: number;
  status: string;
  nextReview: Date;
  lastReviewedAt: Date | null;
  pointsEarned: number;
  correctCount: number;
};

export type DuelEntrySnapshot = {
  id: string;
  turnNumber: number;
  contributorId: string;
  word: string;
  reading: string;
  meaning: string;
  hint: string;
  associationPrompt: string | null;
  distractors?: { ja: string; en: string }[] | null;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function enabledDirectionsForEntry(entry: Pick<DuelEntrySnapshot, "associationPrompt">): DuelDirection[] {
  return entry.associationPrompt && entry.associationPrompt.trim().length > 0
    ? ["ja_to_en", "en_to_ja", "assoc_to_ja"]
    : ["ja_to_en", "en_to_ja"];
}

export function deriveMasteryLevel(
  progress: Pick<DuelProgressSnapshot, "stability" | "repetitions" | "lastReviewedAt"> | null | undefined
): DuelMasteryLevel {
  if (!progress || (progress.repetitions === 0 && !progress.lastReviewedAt)) {
    return "New";
  }
  if (progress.stability >= 21 && progress.repetitions >= 4) return "Mastered";
  if (progress.stability >= 7 && progress.repetitions >= 2) return "Strong";
  if (progress.stability >= 2 || progress.repetitions >= 1) return "Familiar";
  return "Learning";
}

export function computeRetentionPoints(
  grade: ReviewGrade,
  retrievabilityBefore: number
): number {
  const base = BASE_POINTS_BY_GRADE[grade] ?? 0;
  if (base <= 0) return 0;
  const clampedR = Math.max(0, Math.min(1, retrievabilityBefore));
  return Math.round(base * (1 + 0.5 * (1 - clampedR)));
}

export const DUEL_MAX_INTERVAL_DAYS = 14;
export const TURN_MAX_OLDER_CARDS = 6;

export function computeTurnOlderQuota(params: {
  reviewLogs: { entryId: string; userId: string; grade: number; createdAt: Date }[];
  entries: { id: string; turnNumber: number; contributorId: string }[];
  userId: string;
  latestFriendTurn: number | null;
  since: Date;
}): number {
  const newEntryIds = new Set(
    params.entries
      .filter(
        (e) =>
          params.latestFriendTurn !== null &&
          e.turnNumber === params.latestFriendTurn &&
          e.contributorId !== params.userId
      )
      .map((e) => e.id)
  );

  const passedOlderEntryIds = new Set<string>();
  for (const log of params.reviewLogs) {
    if (log.userId !== params.userId) continue;
    if (log.grade < 2) continue;
    if (new Date(log.createdAt) < params.since) continue;
    if (newEntryIds.has(log.entryId)) continue;
    passedOlderEntryIds.add(log.entryId);
  }

  return Math.max(0, TURN_MAX_OLDER_CARDS - passedOlderEntryIds.size);
}

export function scheduleDuelCard(params: {
  progress: DuelProgressSnapshot | null;
  grade: ReviewGrade;
  now?: Date;
  maxIntervalDays?: number;
  usedHint?: boolean;
}) {
  const now = params.now ?? new Date();
  const scheduler = createScheduler({
    parameters: DEFAULT_FSRS_PARAMETERS,
    desiredRetention: 0.9,
  });

  const existing = params.progress;
  const isFirst = !existing || (existing.repetitions === 0 && !existing.lastReviewedAt);

  const daysElapsed =
    existing?.lastReviewedAt != null
      ? Math.max(0, (now.getTime() - new Date(existing.lastReviewedAt).getTime()) / MS_PER_DAY)
      : 0;

  const retrievabilityBefore = isFirst
    ? 1.0
    : scheduler.calculateRetrievability(daysElapsed, existing.stability);

  const baseState = isFirst
    ? scheduler.initializeCard(params.grade)
    : {
        difficulty: existing.difficulty,
        stability: existing.stability,
        retrievability: retrievabilityBefore,
      };

  const result = scheduler.schedule(baseState, params.grade, {
    desiredRetention: 0.9,
    maxIntervalDays: params.maxIntervalDays ?? DUEL_MAX_INTERVAL_DAYS,
  });

  const nextInterval = Math.max(
    params.grade === 0 ? 0 : 1,
    Math.round((result.nextReview.getTime() - now.getTime()) / MS_PER_DAY)
  );

  // Only award retention points on legitimate due/initial reviews (prevent farming ahead).
  const isScheduled = isFirst || (existing?.nextReview != null && new Date(existing.nextReview) <= now);
  const rawPoints = isScheduled
    ? computeRetentionPoints(params.grade, retrievabilityBefore)
    : 0;
  const pointsAwarded = params.usedHint ? Math.round(rawPoints * 0.5) : rawPoints;

  const nextRepetitions = params.grade === 0 ? 0 : (existing?.repetitions ?? 0) + 1;
  const nextLapses = params.grade === 0 ? (existing?.lapses ?? 0) + 1 : existing?.lapses ?? 0;

  return {
    retrievabilityBefore,
    pointsAwarded,
    nextState: {
      difficulty: result.difficulty,
      stability: result.stability,
      retrievability: result.retrievability,
      interval: nextInterval,
      repetitions: nextRepetitions,
      lapses: nextLapses,
      status: result.status,
      nextReview: result.nextReview,
      lastReviewedAt: now,
    },
  };
}

export type SelectedDuelCard = {
  entry: DuelEntrySnapshot;
  direction: DuelDirection;
  isNewContribution: boolean;
  progress: DuelProgressSnapshot | null;
  retrievability: number;
};

/**
 * Pick the best enabled direction for an entry (prioritizes unreviewed or weakest/overdue).
 */
export function pickDirectionForEntry(
  entry: DuelEntrySnapshot,
  progressByDir: Map<DuelDirection, DuelProgressSnapshot>,
  now: Date
): { direction: DuelDirection; progress: DuelProgressSnapshot | null; retrievability: number } {
  const scheduler = createScheduler({
    parameters: DEFAULT_FSRS_PARAMETERS,
    desiredRetention: 0.9,
  });
  const enabled = enabledDirectionsForEntry(entry);

  let bestDir = enabled[0];
  let bestScore = -Infinity;
  let bestProgress: DuelProgressSnapshot | null = null;
  let bestR = 1.0;

  for (const dir of enabled) {
    const p = progressByDir.get(dir) ?? null;
    if (!p || !p.lastReviewedAt) {
      // Unseen direction gets highest priority (favor ja_to_en slightly before en_to_ja on ties)
      const score = dir === "ja_to_en" ? 1002 : dir === "en_to_ja" ? 1001 : 1000;
      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
        bestProgress = p;
        bestR = 1.0;
      }
      continue;
    }

    const daysElapsed = Math.max(0, (now.getTime() - new Date(p.lastReviewedAt).getTime()) / MS_PER_DAY);
    const r = scheduler.calculateRetrievability(daysElapsed, p.stability);
    const overdueMs = now.getTime() - new Date(p.nextReview).getTime();
    const isDue = overdueMs >= 0;
    const isFailedRetry = p.repetitions === 0;
    const score = (isFailedRetry ? 2000 : isDue ? 500 : 0) + (1 - r) * 100 + p.lapses * 10 + overdueMs / MS_PER_DAY;
    if (score > bestScore) {
      bestScore = score;
      bestDir = dir;
      bestProgress = p;
      bestR = r;
    }
  }

  return { direction: bestDir, progress: bestProgress, retrievability: bestR };
}

/**
 * Select cards for a turn review (latest friend contributions + up to 3 older due cards)
 * or for an anytime "Review Now" session.
 */
export function selectTurnReviewCards(params: {
  entries: DuelEntrySnapshot[];
  progressList: DuelProgressSnapshot[];
  userId: string;
  latestFriendTurn: number | null;
  maxOlder?: number;
  now?: Date;
}): SelectedDuelCard[] {
  const now = params.now ?? new Date();
  const maxOlder = params.maxOlder ?? 6;

  const progressMap = new Map<string, Map<DuelDirection, DuelProgressSnapshot>>();
  for (const p of params.progressList) {
    if (p.userId !== params.userId) continue;
    let dirMap = progressMap.get(p.entryId);
    if (!dirMap) {
      dirMap = new Map();
      progressMap.set(p.entryId, dirMap);
    }
    dirMap.set(p.direction, p);
  }

  const requiredNew: SelectedDuelCard[] = [];
  const failedNew: SelectedDuelCard[] = [];
  const olderDue: { card: SelectedDuelCard; priority: number }[] = [];
  const failedOlder: { card: SelectedDuelCard; lastReviewedAt: number }[] = [];

  for (const entry of params.entries) {
    const dirMap = progressMap.get(entry.id) ?? new Map<DuelDirection, DuelProgressSnapshot>();
    const picked = pickDirectionForEntry(entry, dirMap, now);

    const isLatestFromFriend =
      params.latestFriendTurn !== null &&
      entry.turnNumber === params.latestFriendTurn &&
      entry.contributorId !== params.userId;

    if (isLatestFromFriend) {
      // Require at least 1 passing review (repetitions >= 1) on the friend's new word.
      const alreadyPassedLatest = Array.from(dirMap.values()).some(
        (p) => p.repetitions >= 1
      );
      if (!alreadyPassedLatest) {
        const failedBefore = Array.from(dirMap.values()).some(
          (p) => p.repetitions === 0 && p.lastReviewedAt != null
        );
        const card: SelectedDuelCard = {
          entry,
          direction: picked.direction,
          isNewContribution: true,
          progress: picked.progress,
          retrievability: picked.retrievability,
        };
        if (failedBefore) failedNew.push(card);
        else requiredNew.push(card);
      }
      continue;
    }

    const p = picked.progress;
    const isFailedRetry = Boolean(p && p.repetitions === 0 && p.lastReviewedAt != null);
    if (isFailedRetry && p) {
      failedOlder.push({
        card: {
          entry,
          direction: picked.direction,
          isNewContribution: false,
          progress: p,
          retrievability: picked.retrievability,
        },
        lastReviewedAt: new Date(p.lastReviewedAt!).getTime(),
      });
      continue;
    }

    const isUnseen = !p || !p.lastReviewedAt;
    const reviewedSameEntryRecently = Array.from(dirMap.values()).some(
      (d) => d.lastReviewedAt != null && now.getTime() - new Date(d.lastReviewedAt).getTime() < 12 * 60 * 60 * 1000
    );
    const isDue = (!p || new Date(p.nextReview) <= now) && !(isUnseen && reviewedSameEntryRecently);
    if (isDue) {
      const overdueDays = p ? Math.max(0, (now.getTime() - new Date(p.nextReview).getTime()) / MS_PER_DAY) : 1;
      const priority =
        overdueDays * 10 +
        (1 - picked.retrievability) * 50 +
        (p?.lapses ?? 0) * 15;
      olderDue.push({
        card: {
          entry,
          direction: picked.direction,
          isNewContribution: false,
          progress: p,
          retrievability: picked.retrievability,
        },
        priority,
      });
    }
  }

  olderDue.sort((a, b) => b.priority - a.priority);
  failedOlder.sort((a, b) => a.lastReviewedAt - b.lastReviewedAt);
  const retries = [...failedOlder.map((x) => x.card), ...failedNew];
  const freshOlderLimit = Math.max(0, maxOlder - failedOlder.length);
  const olderSelected = olderDue.slice(0, freshOlderLimit).map((x) => x.card);

  if (requiredNew.length === 0 || olderSelected.length === 0) {
    return [...requiredNew, ...olderSelected, ...retries];
  }
  // Mix the new card into the middle of the round instead of always first
  const insertAt = Math.min(olderSelected.length, Math.max(1, Math.floor(olderSelected.length / 2)));
  return [
    ...olderSelected.slice(0, insertAt),
    ...requiredNew,
    ...olderSelected.slice(insertAt),
    ...retries,
  ];
}

export type DuelPos = "noun" | "verb" | "adjective" | "adverb";

const FALLBACK_DISTRACTORS_BY_POS: Record<DuelPos, { ja: string; en: string }[]> = {
  noun: [
    { ja: "空 (そら)", en: "sky" },
    { ja: "海 (うみ)", en: "ocean" },
    { ja: "時間 (じかん)", en: "time" },
    { ja: "友達 (ともだち)", en: "friend" },
    { ja: "音楽 (おんがく)", en: "music" },
    { ja: "映画 (えいが)", en: "movie" },
    { ja: "本 (ほん)", en: "book" },
    { ja: "桜 (さくら)", en: "cherry blossom" },
    { ja: "雨 (あめ)", en: "rain" },
    { ja: "青 (あお)", en: "blue" },
    { ja: "赤 (あか)", en: "red" },
  ],
  verb: [
    { ja: "食べる (たべる)", en: "to eat" },
    { ja: "走る (はしる)", en: "to run" },
    { ja: "飲む (のむ)", en: "to drink" },
    { ja: "書く (かく)", en: "to write" },
    { ja: "読む (よむ)", en: "to read" },
    { ja: "聞く (きく)", en: "to listen" },
    { ja: "話す (はなす)", en: "to speak" },
    { ja: "歩く (あるく)", en: "to walk" },
    { ja: "寝る (ねる)", en: "to sleep" },
  ],
  adjective: [
    { ja: "幸せ (しあわせ)", en: "happy" },
    { ja: "大きい (おおきい)", en: "big" },
    { ja: "小さい (ちいさい)", en: "small" },
    { ja: "新しい (あたらしい)", en: "new" },
    { ja: "古い (ふるい)", en: "old" },
    { ja: "楽しい (たのしい)", en: "fun" },
    { ja: "難しい (むずかしい)", en: "difficult" },
    { ja: "静か (しずか)", en: "quiet" },
  ],
  adverb: [
    { ja: "ゆっくり", en: "slowly" },
    { ja: "すぐ", en: "immediately" },
    { ja: "とても", en: "very" },
    { ja: "いつも", en: "always" },
    { ja: "ときどき", en: "sometimes" },
    { ja: "もう", en: "already" },
  ],
};

export function normalizePos(rawPos: string | null | undefined, word: string, meaning: string): DuelPos {
  const lower = (rawPos ?? "").toLowerCase();
  if (lower.includes("verb")) return "verb";
  if (lower.includes("adj")) return "adjective";
  if (lower.includes("adv")) return "adverb";
  if (lower.includes("noun")) return "noun";

  const m = meaning.trim().toLowerCase();
  if (m.startsWith("to ")) return "verb";
  if (word.endsWith("い") && !word.endsWith("きいろ") && !word.endsWith("あおい")) return "adjective";
  return "noun";
}

export function formatJapaneseChoice(word: string, reading: string): string {
  return reading && reading !== word ? `${word} (${reading})` : word;
}

export function correctAnswerForDirection(
  entry: Pick<DuelEntrySnapshot, "word" | "reading" | "meaning">,
  direction: DuelDirection
): string {
  return direction === "ja_to_en"
    ? entry.meaning
    : formatJapaneseChoice(entry.word, entry.reading);
}

/**
 * Build 6 deterministic-per-entry shuffled multiple-choice options
 * (1 correct + 5 POS-matched distractors from shared deck / dictionary / fallback pool).
 */
export function buildMultipleChoiceOptions(
  target: Pick<DuelEntrySnapshot, "id" | "word" | "reading" | "meaning" | "distractors">,
  direction: DuelDirection,
  allEntries: Pick<DuelEntrySnapshot, "id" | "word" | "reading" | "meaning">[],
  optionsConfig?: {
    targetPos?: DuelPos;
    posByEntryId?: Map<string, DuelPos>;
    extraDictPool?: { word: string; reading: string; meaning: string; pos: DuelPos }[];
    choiceCount?: number;
    repetitions?: number;
    lapses?: number;
  }
): string[] {
  const choiceCount = optionsConfig?.choiceCount ?? 6;
  const targetPos =
    optionsConfig?.targetPos ?? normalizePos(null, target.word, target.meaning);
  const correct = correctAnswerForDirection(target, direction);
  const pool: string[] = [];

  const pushIfUnique = (candidate: string) => {
    if (candidate && candidate !== correct && !pool.includes(candidate)) {
      pool.push(candidate);
    }
  };

  // 0. AI-generated hint/theme-relevant distractors stored on the entry
  const targetMeaningLower = target.meaning.trim().toLowerCase();
  for (const d of target.distractors ?? []) {
    if (d.en.trim().toLowerCase() === targetMeaningLower) continue;
    pushIfUnique(direction === "ja_to_en" ? d.en : d.ja);
  }

  // 1. Same-POS entries from the shared deck
  for (const e of allEntries) {
    if (e.id === target.id) continue;
    const ePos =
      optionsConfig?.posByEntryId?.get(e.id) ??
      normalizePos(null, e.word, e.meaning);
    if (ePos === targetPos) {
      pushIfUnique(correctAnswerForDirection(e, direction));
    }
  }

  // 2. Same-POS words from the database dictionary (skip exact-meaning synonyms)
  for (const d of optionsConfig?.extraDictPool ?? []) {
    if (d.pos === targetPos && d.meaning.trim().toLowerCase() !== targetMeaningLower) {
      pushIfUnique(
        direction === "ja_to_en" ? d.meaning : formatJapaneseChoice(d.word, d.reading)
      );
    }
  }

  // 3. Same-POS built-in fallback distractors
  for (const fb of FALLBACK_DISTRACTORS_BY_POS[targetPos]) {
    pushIfUnique(direction === "ja_to_en" ? fb.en : fb.ja);
  }

  // 4. Last resort: any other fallback distractors if still short
  if (pool.length < choiceCount - 1) {
    for (const posKey of Object.keys(FALLBACK_DISTRACTORS_BY_POS) as DuelPos[]) {
      for (const fb of FALLBACK_DISTRACTORS_BY_POS[posKey]) {
        pushIfUnique(direction === "ja_to_en" ? fb.en : fb.ja);
      }
    }
  }

  const distractors = pool.slice(0, choiceCount - 1);
  const options = [correct, ...distractors];

  // Deterministic Fisher-Yates shuffle seeded by entry id + direction + repetitions + lapses
  let seed = 0;
  const key = `${target.id}:${direction}:${optionsConfig?.repetitions ?? 0}:${optionsConfig?.lapses ?? 0}`;
  for (let i = 0; i < key.length; i++) {
    seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  }
  for (let i = options.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
