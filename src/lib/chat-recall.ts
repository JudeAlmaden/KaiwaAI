import type { RecallItem } from "./gemini/types";

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "you", "your", "have", "from",
  "are", "was", "were", "what", "when", "where", "how", "why", "who", "did",
  "does", "will", "would", "could", "should", "can", "about", "just", "like",
  "into", "some", "more", "very", "really", "today", "yesterday", "tomorrow",
  "です", "ます", "ました", "ません", "でした", "こと", "もの", "それ", "これ",
  "あれ", "ここ", "そこ", "あそこ", "私", "わたし", "ぼく", "あなた",
]);

/**
 * Extract search terms from mixed Japanese + English user messages.
 * Handles English words (>= 2 chars) as well as Japanese kanji compounds,
 * katakana words, and hiragana runs (>= 2 chars).
 */
export function extractRecallTerms(text: string): string[] {
  const normalized = text.trim();
  if (!normalized) return [];

  const terms = new Set<string>();

  // Latin words (min 2 chars)
  for (const m of normalized.match(/[a-zA-Z0-9]{2,}/g) ?? []) {
    const lower = m.toLowerCase();
    if (!STOP_WORDS.has(lower)) terms.add(lower);
  }

  // Kanji runs (1+ chars when 2+, or single kanji when paired with kana)
  for (const m of normalized.match(/[\u4E00-\u9FFF]{1,}/g) ?? []) {
    if (!STOP_WORDS.has(m)) terms.add(m);
  }

  // Katakana runs (>= 2 chars)
  for (const m of normalized.match(/[\u30A0-\u30FFー]{2,}/g) ?? []) {
    if (!STOP_WORDS.has(m)) terms.add(m);
  }

  // Hiragana runs (>= 2 chars, excluding common particles/auxiliaries)
  for (const m of normalized.match(/[\u3040-\u309F]{2,}/g) ?? []) {
    if (!STOP_WORDS.has(m)) terms.add(m);
  }

  return Array.from(terms).slice(0, 10);
}

export function truncateRecallText(text: string, max = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function scoreRecallMatch(
  text: string,
  terms: string[],
  boost = 0
): number {
  if (!text || terms.length === 0) return 0;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const t of terms) {
    if (lower.includes(t)) hits += 1;
  }
  if (hits === 0) return 0;
  return hits / terms.length + boost;
}

export function rankRecallItems(
  candidates: RecallItem[],
  limit = 6
): RecallItem[] {
  const seen = new Set<string>();
  return candidates
    .filter((c) => c.score > 0 && c.content.trim().length > 0)
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      const key = `${c.sourceType}:${c.content.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
