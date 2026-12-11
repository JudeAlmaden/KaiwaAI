import type { CardSourceContext } from "@/lib/review/card-source";
import type { ComponentContext } from "@/lib/kanji-mnemonic/types";

export type Card = {
  id: string;
  type?: "vocabulary" | "kanji";
  word?: string;
  reading?: string;
  romaji?: string;
  meaning?: string;
  partOfSpeech?: string;
  formType?: string | null;
  dictionary?: string | null;
  note?: string | null;
  character?: string;
  meanings?: string[];
  readingsOn?: string[];
  readingsKun?: string[];
  radicals?: string[];
  heisigNumber?: number | null;
  heisigKeyword?: string | null;
  heisigLesson?: number | null;
  customMeaning?: string | null;
  primitives?: string[];
  components?: ComponentContext[];
  /** Kanji this word is built from, with keywords the learner already knows. */
  wordKanji?: ComponentContext[];
  mnemonic?: string;
  status?: "new" | "learning" | "known";
  /** The chat exchange the card was first saved from. */
  sourceContext?: CardSourceContext | null;
  /** SRS counters — lapses drive the leech badge. */
  lapses?: number;
  timesReviewed?: number;
  interval?: number;
  repetitions?: number;
  easeFactor?: number;
  nextReview?: string | Date | null;
  lastReviewedAt?: string | Date | null;
  difficulty?: number | null;
  stability?: number | null;
  retrievability?: number | null;
  _pool?: "active" | "maintenance";
};
