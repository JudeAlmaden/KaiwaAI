import type { ReviewGrade } from "@/lib/srs";
import { applyFsrsReview, type ReviewableCard } from "./apply-review";

export type IntervalPreviewMap = Record<ReviewGrade, string>;

export type PreviewableCard = {
  id: string;
  type?: "vocabulary" | "kanji";
  status?: string;
  easeFactor?: number;
  interval?: number;
  repetitions?: number;
  timesReviewed?: number;
  lapses?: number;
  nextReview?: string | Date | null;
  lastReviewedAt?: string | Date | null;
  difficulty?: number | null;
  stability?: number | null;
  retrievability?: number | null;
};

export function formatIntervalPreview(days: number, grade: ReviewGrade): string {
  if (grade === 0) return "10m";
  if (days <= 0) return "1d";
  if (days < 30) return `${days}d`;
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30));
    return `${months}mo`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, "");
  return `${years}y`;
}

export function previewCardIntervals(
  card: PreviewableCard,
  options?: { desiredRetention?: number; maxIntervalDays?: number }
): IntervalPreviewMap {
  const reviewable: ReviewableCard = {
    id: card.id,
    userId: "preview",
    easeFactor: card.easeFactor ?? 2.5,
    interval: card.interval ?? 0,
    repetitions: card.repetitions ?? 0,
    status: card.status ?? "new",
    nextReview: card.nextReview ? new Date(card.nextReview) : null,
    lastReviewedAt: card.lastReviewedAt ? new Date(card.lastReviewedAt) : null,
    timesReviewed: card.timesReviewed ?? 0,
    lapses: card.lapses ?? 0,
    difficulty: card.difficulty ?? null,
    stability: card.stability ?? null,
    retrievability: card.retrievability ?? null,
  };

  const cardType = card.type === "kanji" ? "kanji" : "flashcard";
  const grades: ReviewGrade[] = [0, 1, 2, 3];
  const result = {} as IntervalPreviewMap;

  for (const grade of grades) {
    const update = applyFsrsReview({
      card: reviewable,
      grade,
      cardType,
      desiredRetention: options?.desiredRetention,
      maxIntervalDays: options?.maxIntervalDays,
    });
    result[grade] = formatIntervalPreview(update.interval, grade);
  }

  return result;
}
