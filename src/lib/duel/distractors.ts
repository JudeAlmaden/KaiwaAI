import { hasAnyKey, keysForRequest } from "../api-keys";
import { getAutoFallback, UTILITY_DEFAULT_MODEL, utilityFallbackOrder } from "../model-config";

export type DuelDistractor = {
  ja: string;
  en: string;
};

const DISTRACTOR_SCHEMA = {
  type: "object",
  properties: {
    distractors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ja: { type: "string" },
          en: { type: "string" },
        },
        required: ["ja", "en"],
      },
    },
  },
  required: ["distractors"],
};

/**
 * Generate 5 plausible, theme/hint-relevant multiple-choice distractors for a
 * duel entry using Gemini. Returns null on any error or missing API key so
 * callers can safely fall back to the dictionary pool.
 */
export async function generateDuelDistractors(input: {
  word: string;
  reading?: string;
  meaning: string;
  hint?: string;
  associationPrompt?: string | null;
}): Promise<DuelDistractor[] | null> {
  if (!hasAnyKey()) return null;

  const keys = keysForRequest();
  const models = getAutoFallback() ? utilityFallbackOrder() : [UTILITY_DEFAULT_MODEL];

  const hintContext = [
    input.hint?.trim() ? `Hint: "${input.hint.trim()}"` : "",
    input.associationPrompt?.trim() ? `Association prompt: "${input.associationPrompt.trim()}"` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = `Generate 5 plausible but clearly incorrect multiple-choice distractors for a Japanese vocabulary quiz.

Target word: ${input.word}${input.reading ? ` (${input.reading})` : ""}
Target English meaning: ${input.meaning}
${hintContext ? `${hintContext}\n` : ""}
Rules:
1. Pick 5 Japanese words of the SAME part of speech and related to the theme/context of the target word and hint (so the quiz feels thoughtful and the hint is genuinely helpful).
2. NONE of the 5 words may be the target word itself or an exact synonym of "${input.meaning}".
3. Format "ja" as "Word (reading)" when it has kanji (e.g. "秘密 (ひみつ)"), or just the kana word if kana-only (e.g. "ゆっくり").
4. Format "en" as a concise 1-4 word English meaning (NO example sentences, NO semicolons).
5. Return ONLY valid JSON matching the schema.`;

  const requestBody = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: DISTRACTOR_SCHEMA,
      temperature: 0.5,
      maxOutputTokens: 512,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  const targetEnLower = input.meaning.trim().toLowerCase();

  for (const model of models) {
    for (const key of keys) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: requestBody,
            signal: AbortSignal.timeout(8000),
          }
        );
        if (!res.ok) continue;

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) continue;

        const parsed = JSON.parse(text) as { distractors?: DuelDistractor[] };
        if (!Array.isArray(parsed.distractors)) continue;

        const cleaned: DuelDistractor[] = [];
        const seenJa = new Set<string>();
        const seenEn = new Set<string>();

        for (const item of parsed.distractors) {
          const ja = String(item?.ja ?? "").trim();
          const en = String(item?.en ?? "").trim();
          if (!ja || !en) continue;
          if (ja.startsWith(input.word) || en.toLowerCase() === targetEnLower) continue;
          if (seenJa.has(ja) || seenEn.has(en.toLowerCase())) continue;
          seenJa.add(ja);
          seenEn.add(en.toLowerCase());
          cleaned.push({ ja: ja.slice(0, 100), en: en.slice(0, 80) });
          if (cleaned.length >= 5) break;
        }

        if (cleaned.length >= 3) return cleaned;
      } catch {
        // Try next key/model
      }
    }
  }

  return null;
}

export function parseDuelDistractors(raw: string | null | undefined): DuelDistractor[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (x): x is DuelDistractor =>
        Boolean(x) && typeof x.ja === "string" && typeof x.en === "string"
    );
  } catch {
    return null;
  }
}
