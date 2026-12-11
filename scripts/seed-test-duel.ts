/**
 * Local dev helper to test Shared Vocabulary Duel without manually creating a second account.
 *
 * Usage:
 *   npx tsx scripts/seed-test-duel.ts            # Create a fresh duel where Yuki sent Turn 5 (+1 new + 4 due)
 *   npx tsx scripts/seed-test-duel.ts --reset    # Clear old Yuki test duels first, then create fresh
 *   npx tsx scripts/seed-test-duel.ts <CODE>     # Have Yuki join & play her turn (+1 word) on an existing match
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { generateDuelCode } from "../src/lib/duel/queries";
import { scheduleDuelCard } from "../src/lib/duel/engine";

const BOT_EMAIL = "duel-test-friend@kaiwaai.local";

async function main() {
  const rawArg = process.argv[2]?.trim();
  const shouldReset = process.argv.includes("--reset");
  const codeArg = rawArg && !rawArg.startsWith("--") ? rawArg : undefined;

  const passwordHash = await bcrypt.hash("testpass123", 10);
  const bot = await prisma.user.upsert({
    where: { email: BOT_EMAIL },
    update: {},
    create: {
      email: BOT_EMAIL,
      name: "Yuki (Test Friend)",
      password: passwordHash,
    },
  });

  if (shouldReset) {
    const del = await prisma.vocabDuelMatch.deleteMany({
      where: { OR: [{ playerAId: bot.id }, { playerBId: bot.id }] },
    });
    console.log(`Cleared ${del.count} existing Yuki test duel(s).`);
  }

  const mainUser = await prisma.user.findFirst({
    where: { email: { not: BOT_EMAIL } },
    orderBy: { createdAt: "asc" },
  });

  if (!mainUser) {
    console.error("No main user found in database. Register your main account first.");
    process.exit(1);
  }

  if (codeArg) {
    const match = await prisma.vocabDuelMatch.findUnique({
      where: { code: codeArg },
      include: { entries: true },
    });
    if (!match) {
      console.error(`Match ${codeArg} not found.`);
      process.exit(1);
    }

    const otherId = match.playerAId === bot.id ? match.playerBId : match.playerAId;
    if (!otherId) {
      console.error("No opponent found on match.");
      process.exit(1);
    }

    // Have bot claim Player B if empty
    if (!match.playerBId && match.playerAId !== bot.id) {
      await prisma.vocabDuelMatch.update({
        where: { id: match.id },
        data: { playerBId: bot.id, currentTurnUserId: bot.id },
      });
    }

    // Bot grades any unreviewed entries from opponent
    for (const e of match.entries.filter((x) => x.contributorId !== bot.id)) {
      const existing = await prisma.vocabDuelProgress.findUnique({
        where: {
          entryId_userId_direction: {
            entryId: e.id,
            userId: bot.id,
            direction: "ja_to_en",
          },
        },
      });
      if (!existing) {
        const res = scheduleDuelCard({ progress: null, grade: 2 });
        await prisma.vocabDuelProgress.create({
          data: {
            entryId: e.id,
            userId: bot.id,
            direction: "ja_to_en",
            ...res.nextState,
            pointsEarned: res.pointsAwarded,
            correctCount: 1,
          },
        });
      }
    }

    const nextTurn = match.turnNumber + 1;
    await prisma.vocabDuelMatch.update({
      where: { id: match.id },
      data: { turnNumber: nextTurn, currentTurnUserId: otherId },
    });
    await prisma.vocabDuelEntry.create({
      data: {
        matchId: match.id,
        turnNumber: nextTurn,
        contributorId: bot.id,
        word: "懐かしい",
        reading: "なつかしい",
        meaning: "nostalgic",
        hint: "Thinking about old school days",
        associationPrompt: "What feeling hits when you hear an old childhood song?",
        distractors: JSON.stringify([
          { ja: "寂しい (さびしい)", en: "lonely" },
          { ja: "嬉しい (うれしい)", en: "happy" },
          { ja: "恥ずかしい (はずかしい)", en: "embarrassing" },
          { ja: "羨ましい (うらやましい)", en: "envious" },
          { ja: "恋しい (こいしい)", en: "yearning" },
        ]),
      },
    });

    console.log(`Yuki played Turn ${nextTurn} on /duel/${match.code}! It is now your turn.`);
    return;
  }

  // Pull up to 2 of the user's own flashcards for Turns 2 and 4 (fallback to defaults)
  const myFlashcards = await prisma.userFlashcard.findMany({
    where: { userId: mainUser.id, wordId: { not: null } },
    orderBy: { createdAt: "asc" },
    take: 2,
    select: {
      readingOverride: true,
      meaningOverride: true,
      word: { select: { dictionary: true, reading: true, meanings: true } },
    },
  });

  const pickFlashcard = (idx: number) => {
    const fc = myFlashcards[idx];
    if (!fc?.word) return null;
    let meaning = fc.meaningOverride ?? "";
    if (!meaning) {
      try {
        const arr = JSON.parse(fc.word.meanings) as string[];
        if (Array.isArray(arr) && arr.length > 0) meaning = String(arr[0]).split(";")[0]?.trim() ?? "";
      } catch {
        meaning = fc.word.meanings.split(";")[0]?.trim() ?? "";
      }
    }
    if (!meaning) return null;
    return {
      word: fc.word.dictionary,
      reading: fc.readingOverride ?? fc.word.reading,
      meaning,
      hint: "From your personal /vocab deck",
      distractors: null as string | null,
    };
  };

  const myTurn2 = pickFlashcard(0) ?? {
        word: "桜",
        reading: "さくら",
        meaning: "cherry blossom",
        hint: "Blooms every spring in Japan",
        distractors: JSON.stringify([
          { ja: "紅葉 (もみじ)", en: "autumn leaves" },
          { ja: "梅 (うめ)", en: "plum blossom" },
          { ja: "雪 (ゆき)", en: "snow" },
          { ja: "花見 (はなみ)", en: "flower viewing" },
          { ja: "竹 (たけ)", en: "bamboo" },
        ]),
      };

  const myTurn4 = pickFlashcard(1) ?? {
        word: "木漏れ日",
        reading: "こもれび",
        meaning: "sunlight filtering through leaves",
        hint: "Walking through a forest on a sunny day",
        distractors: JSON.stringify([
          { ja: "夕焼け (ゆうやけ)", en: "sunset glow" },
          { ja: "木陰 (こかげ)", en: "shade of a tree" },
          { ja: "そよ風 (そよかぜ)", en: "gentle breeze" },
          { ja: "朝露 (あさつゆ)", en: "morning dew" },
          { ja: "星空 (ほしぞら)", en: "starry sky" },
        ]),
      };

  // Create a fresh multi-turn match where Yuki just sent Turn 5 (+1 new word)
  // and 4 older shared words are due for review, so you get a 5-card mixed round.
  const code = await generateDuelCode();
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

  const match = await prisma.vocabDuelMatch.create({
    data: {
      code,
      playerAId: bot.id,
      playerBId: mainUser.id,
      currentTurnUserId: mainUser.id,
      turnNumber: 5,
      entries: {
        create: [
          {
            turnNumber: 1,
            contributorId: bot.id,
            word: "黄色",
            reading: "きいろ",
            meaning: "yellow",
            hint: "it's my favourite color :D",
            associationPrompt: "What is my favourite color in Japanese?",
            distractors: JSON.stringify([
              { ja: "赤 (あか)", en: "red" },
              { ja: "青 (あお)", en: "blue" },
              { ja: "緑 (みどり)", en: "green" },
              { ja: "白 (しろ)", en: "white" },
              { ja: "紫 (むらさき)", en: "purple" },
            ]),
          },
          {
            turnNumber: 2,
            contributorId: mainUser.id,
            word: myTurn2.word,
            reading: myTurn2.reading,
            meaning: myTurn2.meaning,
            hint: myTurn2.hint,
            associationPrompt: null,
            distractors: myTurn2.distractors,
          },
          {
            turnNumber: 3,
            contributorId: bot.id,
            word: "散歩",
            reading: "さんぽ",
            meaning: "a walk / stroll",
            hint: "Relaxing evening routine",
            associationPrompt: null,
            distractors: JSON.stringify([
              { ja: "旅行 (りょこう)", en: "travel" },
              { ja: "昼寝 (ひるね)", en: "afternoon nap" },
              { ja: "買い物 (かいもの)", en: "shopping" },
              { ja: "運動 (うんどう)", en: "exercise" },
              { ja: "読書 (どくしょ)", en: "reading books" },
            ]),
          },
          {
            turnNumber: 4,
            contributorId: mainUser.id,
            word: myTurn4.word,
            reading: myTurn4.reading,
            meaning: myTurn4.meaning,
            hint: myTurn4.hint,
            associationPrompt: null,
            distractors: myTurn4.distractors,
          },
          {
            turnNumber: 5,
            contributorId: bot.id,
            word: "約束",
            reading: "やくそく",
            meaning: "promise",
            hint: "Something you never break",
            associationPrompt: null,
            distractors: JSON.stringify([
              { ja: "秘密 (ひみつ)", en: "secret" },
              { ja: "規則 (きそく)", en: "rule" },
              { ja: "信頼 (しんらい)", en: "trust" },
              { ja: "嘘 (うそ)", en: "lie" },
              { ja: "契約 (けいやく)", en: "contract" },
            ]),
          },
        ],
      },
    },
    include: { entries: true },
  });

  // Mark the 4 older entries as previously reviewed and now due for mainUser,
  // plus give Yuki progress & review logs so Progress/Activity/Since-last-turn populate.
  const olderEntries = match.entries.filter((e) => e.turnNumber < 5);
  await prisma.vocabDuelProgress.createMany({
    data: [
      ...olderEntries.map((e) => ({
        entryId: e.id,
        userId: mainUser.id,
        direction: "ja_to_en",
        difficulty: 5.0,
        stability: 1.5,
        retrievability: 0.8,
        interval: 1,
        repetitions: 1,
        lapses: 0,
        status: "learning",
        nextReview: oneHourAgo,
        lastReviewedAt: twoDaysAgo,
        pointsEarned: 10,
        correctCount: 1,
      })),
      ...olderEntries.map((e) => ({
        entryId: e.id,
        userId: bot.id,
        direction: "ja_to_en",
        difficulty: 4.8,
        stability: 2.2,
        retrievability: 0.9,
        interval: 2,
        repetitions: 1,
        lapses: 0,
        status: "learning",
        nextReview: new Date(Date.now() + 24 * 60 * 60 * 1000),
        lastReviewedAt: oneHourAgo,
        pointsEarned: 10,
        correctCount: 1,
      })),
    ],
  });

  await prisma.vocabDuelReviewLog.createMany({
    data: olderEntries.flatMap((e) => [
      {
        matchId: match.id,
        entryId: e.id,
        userId: mainUser.id,
        direction: "ja_to_en",
        grade: 2,
        retrievabilityBefore: 1.0,
        pointsAwarded: 10,
        createdAt: twoDaysAgo,
      },
      {
        matchId: match.id,
        entryId: e.id,
        userId: bot.id,
        direction: "ja_to_en",
        grade: 2,
        retrievabilityBefore: 0.85,
        pointsAwarded: 11,
        createdAt: oneHourAgo,
      },
    ]),
  });

  console.log(`Created test duel for ${mainUser.email}!`);
  console.log(`Open: http://localhost:3000/duel/${code}`);
  console.log(`(Optional second account login: ${BOT_EMAIL} / testpass123)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
