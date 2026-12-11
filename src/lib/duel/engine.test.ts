import { describe, it, expect } from "vitest";
import {
  buildMultipleChoiceOptions,
  computeRetentionPoints,
  computeTurnOlderQuota,
  correctAnswerForDirection,
  deriveMasteryLevel,
  scheduleDuelCard,
  selectTurnReviewCards,
  type DuelEntrySnapshot,
  type DuelProgressSnapshot,
} from "./engine";

describe("duel engine", () => {
  it("awards 0 points on Again and scales points by retrievability on passing grades", () => {
    expect(computeRetentionPoints(0, 0.2)).toBe(0);
    expect(computeRetentionPoints(2, 1.0)).toBe(10);
    expect(computeRetentionPoints(2, 0.0)).toBe(15);
    expect(computeRetentionPoints(3, 0.5)).toBe(15);
  });

  it("derives mastery levels from FSRS stability and repetitions", () => {
    expect(deriveMasteryLevel(null)).toBe("New");
    expect(deriveMasteryLevel({ stability: 0.4, repetitions: 0, lastReviewedAt: new Date() })).toBe("Learning");
    expect(deriveMasteryLevel({ stability: 3, repetitions: 1, lastReviewedAt: new Date() })).toBe("Familiar");
    expect(deriveMasteryLevel({ stability: 10, repetitions: 2, lastReviewedAt: new Date() })).toBe("Strong");
    expect(deriveMasteryLevel({ stability: 25, repetitions: 4, lastReviewedAt: new Date() })).toBe("Mastered");
  });

  it("schedules independent FSRS updates and prevents farming points ahead of schedule", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const first = scheduleDuelCard({ progress: null, grade: 2, now });
    expect(first.pointsAwarded).toBe(10);
    expect(first.nextState.repetitions).toBe(1);
    expect(first.nextState.nextReview.getTime()).toBeGreaterThan(now.getTime());

    // Early re-review immediately after should award 0 points
    const earlyRepeat = scheduleDuelCard({
      progress: {
        entryId: "e1",
        userId: "u1",
        direction: "ja_to_en",
        ...first.nextState,
        pointsEarned: first.pointsAwarded,
        correctCount: 1,
      },
      grade: 3,
      now: new Date(now.getTime() + 60_000),
    });
    expect(earlyRepeat.pointsAwarded).toBe(0);
  });

  it("selects friend's latest 2 contributions plus up to 3 older due cards without duplicates", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const entries: DuelEntrySnapshot[] = [
      { id: "e1", turnNumber: 1, contributorId: "u1", word: "黄", reading: "き", meaning: "yellow", hint: "fav", associationPrompt: null },
      { id: "e2", turnNumber: 1, contributorId: "u1", word: "青", reading: "あお", meaning: "blue", hint: "sky", associationPrompt: null },
      { id: "e3", turnNumber: 2, contributorId: "u2", word: "赤", reading: "あか", meaning: "red", hint: "apple", associationPrompt: null },
      { id: "e4", turnNumber: 2, contributorId: "u2", word: "緑", reading: "みどり", meaning: "green", hint: "leaf", associationPrompt: null },
    ];
    const progressList: DuelProgressSnapshot[] = [
      {
        entryId: "e1",
        userId: "u1",
        direction: "ja_to_en",
        difficulty: 5,
        stability: 1,
        retrievability: 0.7,
        interval: 1,
        repetitions: 1,
        lapses: 1,
        status: "learning",
        nextReview: new Date(now.getTime() - 3600_000),
        lastReviewedAt: new Date(now.getTime() - 86400_000),
        pointsEarned: 10,
        correctCount: 1,
      },
    ];

    const selected = selectTurnReviewCards({
      entries,
      progressList,
      userId: "u1",
      latestFriendTurn: 2,
      maxOlder: 3,
      now,
    });

    expect(selected.map((c) => c.entry.id).sort()).toEqual(["e1", "e2", "e3", "e4"]);
    expect(selected.filter((c) => c.isNewContribution)).toHaveLength(2);
  });

  it("builds 6 unique POS-matched options containing the correct answer", () => {
    const entries: DuelEntrySnapshot[] = [
      { id: "e1", turnNumber: 1, contributorId: "u1", word: "黄色", reading: "きいろ", meaning: "yellow", hint: "", associationPrompt: null },
      { id: "e2", turnNumber: 1, contributorId: "u1", word: "泳ぐ", reading: "およぐ", meaning: "to swim", hint: "", associationPrompt: null },
    ];
    const jaToEn = buildMultipleChoiceOptions(entries[0], "ja_to_en", entries);
    expect(jaToEn).toHaveLength(6);
    expect(new Set(jaToEn).size).toBe(6);
    expect(jaToEn).toContain(correctAnswerForDirection(entries[0], "ja_to_en"));
    // Noun prompt should not pull in verb "to swim"
    expect(jaToEn).not.toContain("to swim");

    const verbEnToJa = buildMultipleChoiceOptions(entries[1], "en_to_ja", entries);
    expect(verbEnToJa).toHaveLength(6);
    expect(new Set(verbEnToJa).size).toBe(6);
    expect(verbEnToJa).toContain("泳ぐ (およぐ)");
    expect(verbEnToJa).not.toContain("黄色 (きいろ)");
  });

  it("does not repeat a friend's new contribution after one direction is reviewed", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const entries: DuelEntrySnapshot[] = [
      { id: "e1", turnNumber: 1, contributorId: "u2", word: "黄色", reading: "きいろ", meaning: "yellow", hint: "fav", associationPrompt: "fav color?" },
      { id: "e2", turnNumber: 1, contributorId: "u2", word: "約束", reading: "やくそく", meaning: "promise", hint: "keep", associationPrompt: null },
    ];
    const progressList: DuelProgressSnapshot[] = [
      {
        entryId: "e1",
        userId: "u1",
        direction: "ja_to_en",
        difficulty: 5,
        stability: 2,
        retrievability: 1,
        interval: 2,
        repetitions: 1,
        lapses: 0,
        status: "learning",
        nextReview: new Date(now.getTime() + 86400_000),
        lastReviewedAt: now,
        pointsEarned: 10,
        correctCount: 1,
      },
    ];

    const selected = selectTurnReviewCards({
      entries,
      progressList,
      userId: "u1",
      latestFriendTurn: 1,
      maxOlder: 3,
      now,
    });
    expect(selected.map((c) => c.entry.id)).toEqual(["e2"]);
  });

  it("does not immediately re-queue unseen directions of an entry reviewed within 12 hours", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const entries: DuelEntrySnapshot[] = [
      { id: "e1", turnNumber: 1, contributorId: "u2", word: "黄色", reading: "きいろ", meaning: "yellow", hint: "fav", associationPrompt: "fav color?" },
    ];
    const progressList: DuelProgressSnapshot[] = [
      {
        entryId: "e1",
        userId: "u1",
        direction: "ja_to_en",
        difficulty: 5,
        stability: 2,
        retrievability: 1,
        interval: 2,
        repetitions: 1,
        lapses: 0,
        status: "learning",
        nextReview: new Date(now.getTime() + 86400_000),
        lastReviewedAt: new Date(now.getTime() - 60_000),
        pointsEarned: 10,
        correctCount: 1,
      },
    ];

    const selected = selectTurnReviewCards({
      entries,
      progressList,
      userId: "u1",
      latestFriendTurn: null,
      maxOlder: 6,
      now,
    });
    expect(selected).toEqual([]);
  });

  it("prioritizes AI-generated distractors stored on the entry", () => {
    const entry: DuelEntrySnapshot = {
      id: "e1",
      turnNumber: 1,
      contributorId: "u2",
      word: "約束",
      reading: "やくそく",
      meaning: "promise",
      hint: "Something you never break",
      associationPrompt: null,
      distractors: [
        { ja: "秘密 (ひみつ)", en: "secret" },
        { ja: "規則 (きそく)", en: "rule" },
        { ja: "信頼 (しんらい)", en: "trust" },
        { ja: "嘘 (うそ)", en: "lie" },
        { ja: "契約 (けいやく)", en: "contract" },
      ],
    };
    const enChoices = buildMultipleChoiceOptions(entry, "ja_to_en", [entry]);
    expect(enChoices).toHaveLength(6);
    expect(enChoices).toContain("promise");
    expect(enChoices).toContain("secret");
    expect(enChoices).toContain("trust");

    const jaChoices = buildMultipleChoiceOptions(entry, "en_to_ja", [entry]);
    expect(jaChoices).toHaveLength(6);
    expect(jaChoices).toContain("約束 (やくそく)");
    expect(jaChoices).toContain("秘密 (ひみつ)");
  });

  it("halves retention points when a hint is peeked during review", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const withHint = scheduleDuelCard({ progress: null, grade: 2, now, usedHint: true });
    expect(withHint.pointsAwarded).toBe(5);
  });

  it("keeps failed cards in reviewQueue until passed and caps turn quota at 6 older cards", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const turnStart = new Date(now.getTime() - 10 * 60_000);
    const entries: DuelEntrySnapshot[] = [
      { id: "e_old1", turnNumber: 1, contributorId: "u2", word: "桜", reading: "さくら", meaning: "cherry blossom", hint: "", associationPrompt: null },
      { id: "e_old2", turnNumber: 1, contributorId: "u2", word: "海", reading: "うみ", meaning: "ocean", hint: "", associationPrompt: null },
      { id: "e_new", turnNumber: 2, contributorId: "u2", word: "約束", reading: "やくそく", meaning: "promise", hint: "", associationPrompt: null },
    ];

    // Failed new card (repetitions = 0) and failed older card (repetitions = 0) stay in queue at the back
    const progressList: DuelProgressSnapshot[] = [
      {
        entryId: "e_new",
        userId: "u1",
        direction: "ja_to_en",
        difficulty: 5,
        stability: 0.4,
        retrievability: 1,
        interval: 0,
        repetitions: 0,
        lapses: 1,
        status: "learning",
        nextReview: new Date(now.getTime() + 600_000),
        lastReviewedAt: new Date(now.getTime() - 30_000),
        pointsEarned: 0,
        correctCount: 0,
      },
      {
        entryId: "e_old1",
        userId: "u1",
        direction: "ja_to_en",
        difficulty: 5,
        stability: 0.4,
        retrievability: 1,
        interval: 0,
        repetitions: 0,
        lapses: 1,
        status: "learning",
        nextReview: new Date(now.getTime() + 600_000),
        lastReviewedAt: new Date(now.getTime() - 60_000),
        pointsEarned: 0,
        correctCount: 0,
      },
    ];

    const selected = selectTurnReviewCards({
      entries,
      progressList,
      userId: "u1",
      latestFriendTurn: 2,
      maxOlder: 2,
      now,
    });
    // Fresh due card first, then failed older retry, then failed new retry
    expect(selected.map((c) => c.entry.id)).toEqual(["e_old2", "e_old1", "e_new"]);

    // Passing logs in this turn reduce the remaining older-card quota
    const logs = Array.from({ length: 6 }, (_, i) => ({
      entryId: `passed_${i}`,
      userId: "u1",
      grade: 2,
      createdAt: new Date(turnStart.getTime() + (i + 1) * 1000),
    }));
    const quota = computeTurnOlderQuota({
      reviewLogs: logs,
      entries,
      userId: "u1",
      latestFriendTurn: 2,
      since: turnStart,
    });
    expect(quota).toBe(0);
  });
});
