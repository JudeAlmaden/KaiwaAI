import { NextResponse } from "next/server";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT ?? "mailto:noreply@kaiwaai.app";

  if (vapidPublic && vapidPrivate) {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  }

  // Notify players whose turn is waiting (and not yet notified for this turn)
  const matches = await prisma.vocabDuelMatch.findMany({
    where: {
      currentTurnUserId: { not: null },
      playerBId: { not: null },
    },
    include: {
      playerA: { select: { id: true, name: true } },
      playerB: { select: { id: true, name: true } },
      _count: { select: { entries: true } },
    },
  });

  const pending = matches.filter(
    (m) => m.lastNotifiedTurn === null || m.lastNotifiedTurn < m.turnNumber
  );

  let notifiedMatches = 0;
  let sentCount = 0;

  for (const m of pending) {
    const targetUserId = m.currentTurnUserId;
    if (!targetUserId) continue;

    const friendName =
      targetUserId === m.playerAId ? m.playerB?.name ?? "Your friend" : m.playerA.name ?? "Your friend";

    const subs = await prisma.pushSubscription.findMany({
      where: { userId: targetUserId },
    });

    if (vapidPublic && vapidPrivate && subs.length > 0) {
      const payload = JSON.stringify({
        title: "Your turn in Shared Vocab Duel!",
        body: `${friendName} added a new word (${m._count.entries} total). Tap to review!`,
        url: `/duel/${m.code}`,
      });

      for (const sub of subs) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          );
          sentCount++;
        } catch (err: unknown) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          }
        }
      }
    }

    await prisma.vocabDuelMatch.update({
      where: { id: m.id },
      data: { lastNotifiedTurn: m.turnNumber },
    });
    notifiedMatches++;
  }

  // Also notify players who have >= 3 due duel cards on active matches
  // (excluding the turn-waiting user we just notified above).
  const now = new Date();
  const notifiedKeys = new Set(
    pending.map((m) => `${m.id}:${m.currentTurnUserId ?? ""}`)
  );

  const dueRows = await prisma.vocabDuelProgress.groupBy({
    by: ["userId", "entryId"],
    where: { nextReview: { lte: now } },
  });

  if (dueRows.length > 0) {
    const entryIds = Array.from(new Set(dueRows.map((r) => r.entryId)));
    const entries = await prisma.vocabDuelEntry.findMany({
      where: { id: { in: entryIds } },
      select: { id: true, matchId: true },
    });
    const matchByEntry = new Map(entries.map((e) => [e.id, e.matchId]));
    const dueCountByMatchUser = new Map<string, number>();

    for (const r of dueRows) {
      const mId = matchByEntry.get(r.entryId);
      if (!mId) continue;
      const key = `${mId}:${r.userId}`;
      dueCountByMatchUser.set(key, (dueCountByMatchUser.get(key) ?? 0) + 1);
    }

    const matchById = new Map(matches.map((m) => [m.id, m]));
    for (const [key, count] of dueCountByMatchUser.entries()) {
      if (count < 3 || notifiedKeys.has(key)) continue;
      const [mId, userId] = key.split(":");
      const m = matchById.get(mId);
      if (!m) continue;

      const friendName =
        userId === m.playerAId ? m.playerB?.name ?? "your friend" : m.playerA.name ?? "your friend";

      const subs = await prisma.pushSubscription.findMany({ where: { userId } });
      if (vapidPublic && vapidPrivate && subs.length > 0) {
        const payload = JSON.stringify({
          title: `${count} duel cards due for review`,
          body: `Keep your memory sharp in your duel with ${friendName}!`,
          url: `/duel/${m.code}`,
        });
        for (const sub of subs) {
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              payload
            );
            sentCount++;
          } catch (err: unknown) {
            const status = (err as { statusCode?: number })?.statusCode;
            if (status === 404 || status === 410) {
              await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
            }
          }
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    checked: matches.length,
    notifiedMatches,
    pushNotificationsSent: sentCount,
  });
}
