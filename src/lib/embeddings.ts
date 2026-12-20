import { DEFAULT_EMBEDDING_MODEL } from "./model-config";

export const EMBEDDING_DIMENSIONS = 768;

/**
 * Compute a 768-dimension Gemini embedding vector for `text` using the
 * provided API key. Returns null on network/API failure so callers can
 * gracefully fall back to keyword search.
 */
export async function embedText(
  text: string,
  apiKey: string,
  model: string = DEFAULT_EMBEDDING_MODEL
): Promise<number[] | null> {
  const cleanText = text.trim();
  const cleanKey = apiKey.trim();
  if (!cleanText || !cleanKey) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(cleanKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: cleanText.slice(0, 2000) }] },
          outputDimensionality: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(1500),
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      embedding?: { values?: number[] };
    };
    const values = data?.embedding?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
      return null;
    }
    return values;
  } catch {
    return null;
  }
}

export function formatVectorLiteral(vec: number[]): string {
  return `[${vec.map((v) => (Number.isFinite(v) ? v : 0)).join(",")}]`;
}
