// Client-side Groq BYOK helper for cross-provider fallback when Gemini
// models/keys are rate-limited.

const GROQ_KEY_STORAGE = "kaiwa_groq_api_key";
export const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";

export function getGroqApiKey(): string {
  if (typeof window === "undefined") return "";
  return (localStorage.getItem(GROQ_KEY_STORAGE) ?? "").trim();
}

export function setGroqApiKey(key: string) {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (!trimmed) {
    localStorage.removeItem(GROQ_KEY_STORAGE);
    return;
  }
  localStorage.setItem(GROQ_KEY_STORAGE, trimmed);
}

export async function callGroqJson<T>(
  systemPrompt: string,
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  maxTokens: number,
  model: string = DEFAULT_GROQ_MODEL
): Promise<T> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw new Error("No Groq API key configured.");
  }

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        ...messages,
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Groq ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Empty response from Groq.");
  }
  return JSON.parse(text) as T;
}
