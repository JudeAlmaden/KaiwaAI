// Gemini model registry + client-side model/output settings (BYOK, localStorage).

export type GeminiModel = {
  id: string; // API model id used in the endpoint
  label: string; // friendly name
  blurb: string; // one-line description
  tier: "lite" | "balanced" | "pro";
  /** Lower = tried earlier in auto-fallback (high-RPD models first). */
  fallbackRank?: number;
  preview?: boolean;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  thinking?: boolean;
  quotaHint?: string;
};

export type AiEndpoint =
  | "chat"
  | "mnemonics"
  | "quests"
  | "lookup"
  | "summary"
  | "grammar"
  | "duel";

export const AI_ENDPOINTS: {
  id: AiEndpoint;
  label: string;
  description: string;
  recommendedTier: GeminiModel["tier"];
  recommendedNote: string;
}[] = [
  {
    id: "chat",
    label: "Chat",
    description: "Main 1-on-1 Japanese conversations with Kai",
    recommendedTier: "balanced",
    recommendedNote: "Flash or Pro for best replies; Flash-Lite for high daily quota",
  },
  {
    id: "mnemonics",
    label: "Mnemonics & Breakdowns",
    description: "Kanji memory stories and flashcard breakdowns",
    recommendedTier: "balanced",
    recommendedNote: "Flash for creative, vivid memory stories",
  },
  {
    id: "quests",
    label: "Quests",
    description: "Daily quest and challenge generation",
    recommendedTier: "lite",
    recommendedNote: "Flash-Lite — fast and preserves higher-tier quota",
  },
  {
    id: "lookup",
    label: "Word Lookup",
    description: "Tap-to-translate and dictionary definitions",
    recommendedTier: "lite",
    recommendedNote: "Flash-Lite — instant lookups with 500 RPD quota",
  },
  {
    id: "summary",
    label: "Summaries",
    description: "Conversation memory summaries",
    recommendedTier: "lite",
    recommendedNote: "Flash-Lite — background task, saves chat quota",
  },
  {
    id: "grammar",
    label: "Grammar Check",
    description: "Inline Japanese grammar feedback",
    recommendedTier: "balanced",
    recommendedNote: "Flash — accurate particle and nuance checks",
  },
  {
    id: "duel",
    label: "Duel Distractors",
    description: "Multiple-choice quiz options",
    recommendedTier: "lite",
    recommendedNote: "Flash-Lite — fast batch generation",
  },
];

// Curated fallback list of chat-capable Gemini models (structured-output capable).
// Used when offline, before API discovery, or when no API key is set.
export const MODELS: GeminiModel[] = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    blurb: "Fast, high daily quota. Best everyday default.",
    tier: "lite",
    fallbackRank: 0,
    preview: true,
    quotaHint: "500 RPD",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    blurb: "Lightning fast, high daily quota. Strong at translation.",
    tier: "lite",
    fallbackRank: 1,
    preview: true,
    quotaHint: "500 RPD",
  },
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    blurb: "Newest flagship text model. Best replies.",
    tier: "pro",
    fallbackRank: 4,
    preview: true,
    quotaHint: "20 RPD",
    thinking: true,
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    blurb: "High-quality Flash model for nuanced replies.",
    tier: "balanced",
    fallbackRank: 3,
    preview: true,
    quotaHint: "20 RPD",
    thinking: true,
  },
  {
    id: "gemini-3-flash",
    label: "Gemini 3 Flash",
    blurb: "Balanced reasoning and speed.",
    tier: "balanced",
    fallbackRank: 3,
    preview: true,
    quotaHint: "20 RPD",
    thinking: true,
  },
  {
    id: "gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash-Lite",
    blurb: "Stable, low latency.",
    tier: "lite",
    fallbackRank: 2,
    quotaHint: "20 RPD · 10 RPM",
  },
];

export const FALLBACK_MODELS = MODELS;

const CURATED_META_MAP = new Map<string, GeminiModel>(
  MODELS.map((m) => [m.id, m])
);

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
export const SERVER_DEFAULT_MODEL = "gemini-2.5-flash";
export const MAX_FALLBACK_MODELS = 6;
export const MODELS_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Output token cap. Higher = longer replies + more tokenization room, but
// slower and more BYOK quota. Chat replies are short, so this can stay modest.
export const OUTPUT_TOKEN_OPTIONS = [512, 1024, 2048, 4096] as const;
export const DEFAULT_MAX_OUTPUT_TOKENS = 2048;

const MODEL_KEY = "kaiwa_gemini_model";
const MNEMONIC_MODEL_KEY = "kaiwa_mnemonic_model";
const OVERRIDES_KEY = "kaiwa_model_overrides";
const AVAILABLE_MODELS_KEY = "kaiwa_available_models_v4";
const TOKENS_KEY = "kaiwa_max_output_tokens";
const AUTOSAVE_KEY = "kaiwa_autosave_words";
const FALLBACK_KEY = "kaiwa_model_fallback";
const AUTO_MEMORY_KEY = "kaiwa_auto_memory";

// --- Dynamic Model Discovery & Cache ---

type CachedModelsPayload = {
  models: GeminiModel[];
  updatedAt: number;
};

type RawGeminiModel = {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  thinking?: boolean;
};

const EXCLUDED_ID_PATTERNS = [
  /embedding/i,
  /imagen/i,
  /veo/i,
  /tts/i,
  /robotics/i,
  /customtools/i,
  /aqa/i,
  /bisheng/i,
  /native-audio/i,
  /audio/i,
  /transcribe/i,
  /live/i,
  /computer-use/i,
  /deep-research/i,
  /tuning/i,
  /image/i,
  /-exp(?:-|$)/i,
  /^gemini-1\./i,
  /^gemini-2\.0/i,
  /-\d{3}$/, // pinned version snapshots like -001, -002
  /-\d{2}-\d{2}$/, // dated snapshots like -06-17
  /-\d{4}$/, // dated snapshots like -0520
  /-latest$/i,
];

export function formatTokenCount(tokens?: number): string | null {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return null;
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`;
  }
  return String(tokens);
}

function inferTierAndRank(id: string): {
  tier: GeminiModel["tier"];
  fallbackRank: number;
} {
  if (/flash-lite/i.test(id)) return { tier: "lite", fallbackRank: 1 };
  if (/flash/i.test(id)) return { tier: "balanced", fallbackRank: 3 };
  if (/pro|ultra|hydrogen/i.test(id)) return { tier: "pro", fallbackRank: 4 };
  return { tier: "balanced", fallbackRank: 3 };
}

function formatModelLabel(id: string, displayName?: string): string {
  if (displayName && displayName.trim().length > 0) return displayName.trim();
  return id
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Parse and filter Google `/v1beta/models` response into chat-capable Gemini models. */
export function parseGeminiModelsResponse(data: unknown): GeminiModel[] {
  const rawList = (data as { models?: RawGeminiModel[] } | null)?.models;
  if (!Array.isArray(rawList)) return [];

  const seen = new Set<string>();
  const parsed: GeminiModel[] = [];

  for (const raw of rawList) {
    if (!raw?.name) continue;
    const methods = raw.supportedGenerationMethods ?? [];
    if (!methods.includes("generateContent")) continue;

    const id = raw.name.replace(/^models\//, "").trim();
    if (!id.startsWith("gemini-") || seen.has(id)) continue;

    const curated =
      CURATED_META_MAP.get(id) ??
      CURATED_META_MAP.get(id.replace(/-preview$/i, ""));
    if (!curated && EXCLUDED_ID_PATTERNS.some((re) => re.test(id))) {
      continue;
    }

    seen.add(id);
    const limits = {
      ...(typeof raw.inputTokenLimit === "number" ? { inputTokenLimit: raw.inputTokenLimit } : {}),
      ...(typeof raw.outputTokenLimit === "number" ? { outputTokenLimit: raw.outputTokenLimit } : {}),
      ...(typeof raw.thinking === "boolean" ? { thinking: raw.thinking } : {}),
    };

    if (curated) {
      const label =
        id.endsWith("-preview") && !/preview/i.test(curated.label)
          ? `${curated.label} (Preview)`
          : curated.label;
      parsed.push({
        ...curated,
        ...limits,
        id,
        label,
        preview: curated.preview || /preview|exp/i.test(id),
      });
      continue;
    }

    const { tier, fallbackRank } = inferTierAndRank(id);
    const desc = (raw.description ?? "").trim();
    const blurb =
      desc.length > 90 ? `${desc.slice(0, 87).trimEnd()}…` : desc || "Gemini text model.";

    parsed.push({
      id,
      label: formatModelLabel(id, raw.displayName),
      blurb,
      tier,
      fallbackRank,
      preview: /preview|exp/i.test(id),
      ...limits,
    });
  }

  return parsed.sort((a, b) => {
    const rankDiff = (a.fallbackRank ?? 3) - (b.fallbackRank ?? 3);
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label);
  });
}

export type GeminiEmbeddingModel = {
  id: string;
  label: string;
  description: string;
  inputTokenLimit?: number;
};

/** Parse Google `/v1beta/models` response for embedding-capable models (`embedContent`). */
export function parseGeminiEmbeddingModels(data: unknown): GeminiEmbeddingModel[] {
  const rawList = (data as { models?: RawGeminiModel[] } | null)?.models;
  if (!Array.isArray(rawList)) return [];

  const seen = new Set<string>();
  const parsed: GeminiEmbeddingModel[] = [];

  for (const raw of rawList) {
    if (!raw?.name) continue;
    const methods = raw.supportedGenerationMethods ?? [];
    if (!methods.includes("embedContent")) continue;

    const id = raw.name.replace(/^models\//, "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    parsed.push({
      id,
      label: formatModelLabel(id, raw.displayName),
      description: (raw.description ?? "").trim() || "Gemini embedding model.",
      ...(typeof raw.inputTokenLimit === "number"
        ? { inputTokenLimit: raw.inputTokenLimit }
        : {}),
    });
  }

  return parsed.sort((a, b) => {
    if (a.id === DEFAULT_EMBEDDING_MODEL) return -1;
    if (b.id === DEFAULT_EMBEDDING_MODEL) return 1;
    return a.label.localeCompare(b.label);
  });
}

export function getCachedModelsMeta(): {
  models: GeminiModel[];
  updatedAt: number | null;
  fromCache: boolean;
} {
  if (typeof window === "undefined") {
    return { models: MODELS, updatedAt: null, fromCache: false };
  }
  try {
    const raw = localStorage.getItem(AVAILABLE_MODELS_KEY);
    if (!raw) return { models: MODELS, updatedAt: null, fromCache: false };
    const parsed = JSON.parse(raw) as CachedModelsPayload;
    if (Array.isArray(parsed?.models) && parsed.models.length > 0) {
      return {
        models: parsed.models,
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : null,
        fromCache: true,
      };
    }
  } catch {
    // ignore corrupt cache
  }
  return { models: MODELS, updatedAt: null, fromCache: false };
}

export function getAvailableModels(): GeminiModel[] {
  return getCachedModelsMeta().models;
}

export function isModelCacheStale(): boolean {
  const { updatedAt, fromCache } = getCachedModelsMeta();
  if (!fromCache || !updatedAt) return true;
  return Date.now() - updatedAt > MODELS_CACHE_TTL_MS;
}

export async function fetchAvailableModels(apiKey: string): Promise<GeminiModel[]> {
  const trimmed = apiKey.trim();
  if (!trimmed) return getAvailableModels();

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}`
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch models (${res.status})`);
  }
  const data = await res.json();
  const models = parseGeminiModelsResponse(data);
  if (models.length === 0) {
    return getAvailableModels();
  }

  if (typeof window !== "undefined") {
    const payload: CachedModelsPayload = { models, updatedAt: Date.now() };
    localStorage.setItem(AVAILABLE_MODELS_KEY, JSON.stringify(payload));
  }
  return models;
}

function isKnownOrValidGeminiId(id: string | null | undefined): id is string {
  if (!id) return false;
  const available = getAvailableModels();
  if (available.some((m) => m.id === id)) return true;
  return false;
}

// --- In-memory Rate-Limit Cooldown ---

const rateLimitCooldowns = new Map<string, number>();

export function markModelRateLimited(
  modelId: string,
  keyHint = "",
  cooldownMs = 60_000
) {
  rateLimitCooldowns.set(`${modelId}::${keyHint}`, Date.now() + cooldownMs);
}

export function isModelRateLimited(modelId: string, keyHint = ""): boolean {
  const k = `${modelId}::${keyHint}`;
  const until = rateLimitCooldowns.get(k);
  if (!until) return false;
  if (Date.now() >= until) {
    rateLimitCooldowns.delete(k);
    return false;
  }
  return true;
}

export function clearRateLimitCooldowns() {
  rateLimitCooldowns.clear();
}

// --- Default Model & Per-Endpoint Routing ---

export function getDefaultModel(): string {
  if (typeof window === "undefined") return DEFAULT_MODEL;
  const stored = localStorage.getItem(MODEL_KEY);
  if (isKnownOrValidGeminiId(stored)) return stored;
  return DEFAULT_MODEL;
}

export function setDefaultModel(id: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(MODEL_KEY, id);
}

export function getModel(): string {
  return getDefaultModel();
}

export function setModel(id: string) {
  setDefaultModel(id);
}

function readOverrides(): Partial<Record<AiEndpoint, string>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getEndpointOverride(endpoint: AiEndpoint): string | null {
  if (typeof window === "undefined") return null;
  const overrides = readOverrides();
  const direct = overrides[endpoint];
  if (isKnownOrValidGeminiId(direct)) return direct;

  // Legacy migration for kaiwa_mnemonic_model
  if (endpoint === "mnemonics") {
    const legacy = localStorage.getItem(MNEMONIC_MODEL_KEY);
    if (isKnownOrValidGeminiId(legacy)) return legacy;
  }
  return null;
}

export function getEndpointModel(endpoint: AiEndpoint): string {
  return getEndpointOverride(endpoint) ?? getDefaultModel();
}

export function setEndpointModel(endpoint: AiEndpoint, id: string | null) {
  if (typeof window === "undefined") return;
  const overrides = readOverrides();
  if (!id) {
    delete overrides[endpoint];
    if (endpoint === "mnemonics") {
      localStorage.removeItem(MNEMONIC_MODEL_KEY);
    }
  } else {
    overrides[endpoint] = id;
    if (endpoint === "mnemonics") {
      localStorage.setItem(MNEMONIC_MODEL_KEY, id);
    }
  }
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
}

/** Model used for mnemonic stories. Defaults to the default model until overridden. */
export function getMnemonicModel(): string {
  return getEndpointModel("mnemonics");
}

export function setMnemonicModel(id: string) {
  setEndpointModel("mnemonics", id || null);
}

// Auto-fallback toggle: when on, the app tries other models if the chosen one
// is rate-limited/unavailable. On by default.

export function getAutoFallback(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(FALLBACK_KEY) !== "0";
}

export function setAutoFallback(on: boolean) {
  localStorage.setItem(FALLBACK_KEY, on ? "1" : "0");
}

/** Models to try in order: the chosen one first, then the rest sorted by
 *  fallbackRank (high-RPD Lite models first, then lower-RPD models), capped
 *  to avoid long 429 retry storms when many dynamic models are available. */
export function modelFallbackOrder(chosen: string = getDefaultModel()): string[] {
  const tierRank = { lite: 0, balanced: 1, pro: 2 };
  const rankOf = (m: GeminiModel) => m.fallbackRank ?? tierRank[m.tier];
  const rest = getAvailableModels()
    .filter((m) => m.id !== chosen)
    .sort((a, b) => rankOf(a) - rankOf(b));
  return [chosen, ...rest.map((m) => m.id)].slice(0, MAX_FALLBACK_MODELS);
}

export function endpointFallbackOrder(endpoint: AiEndpoint): string[] {
  const chosen = getEndpointModel(endpoint);
  if (!getAutoFallback()) return [chosen];
  return modelFallbackOrder(chosen);
}

export function getMaxOutputTokens(): number {
  if (typeof window === "undefined") return DEFAULT_MAX_OUTPUT_TOKENS;
  const stored = Number(localStorage.getItem(TOKENS_KEY));
  return OUTPUT_TOKEN_OPTIONS.includes(stored as (typeof OUTPUT_TOKEN_OPTIONS)[number])
    ? stored
    : DEFAULT_MAX_OUTPUT_TOKENS;
}

export function setMaxOutputTokens(n: number) {
  localStorage.setItem(TOKENS_KEY, String(n));
}

// Whether to auto-add every word Kai introduces to the deck. Default OFF — the
// deck grows from words the user deliberately taps to add.
export function getAutoSaveWords(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(AUTOSAVE_KEY) === "1";
}

export function setAutoSaveWords(on: boolean) {
  localStorage.setItem(AUTOSAVE_KEY, on ? "1" : "0");
}

// Auto-memory: when on, durable facts Kai notices are saved silently. When off
// (default), they're shown as "Remember this?" suggestions you tap to save.
export function getAutoMemory(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(AUTO_MEMORY_KEY) === "1";
}

export function setAutoMemory(on: boolean) {
  localStorage.setItem(AUTO_MEMORY_KEY, on ? "1" : "0");
}

// --- Online Account Sync (/api/settings/ai) ---

export type SyncedAiSettings = {
  defaultModel?: string;
  overrides?: Partial<Record<AiEndpoint, string>>;
  maxOutputTokens?: number;
  autoFallback?: boolean;
  autoMemory?: boolean;
  autoSaveWords?: boolean;
};

/** Resolve which Gemini model a server-side caller should use given a User's stored `aiSettings` JSON. */
export function resolveServerAiModel(
  aiSettingsRaw: string | SyncedAiSettings | null | undefined,
  endpoint: AiEndpoint = "chat",
  fallback: string = SERVER_DEFAULT_MODEL
): string {
  if (!aiSettingsRaw) return fallback;
  let parsed: SyncedAiSettings | null = null;
  if (typeof aiSettingsRaw === "string") {
    try {
      const json = JSON.parse(aiSettingsRaw);
      parsed = json && typeof json === "object" ? (json as SyncedAiSettings) : null;
    } catch {
      return fallback;
    }
  } else {
    parsed = aiSettingsRaw;
  }
  if (!parsed) return fallback;
  const override = parsed.overrides?.[endpoint];
  if (typeof override === "string" && override.trim()) return override.trim();
  if (typeof parsed.defaultModel === "string" && parsed.defaultModel.trim()) {
    return parsed.defaultModel.trim();
  }
  return fallback;
}

export function exportAiSettings(): SyncedAiSettings {
  return {
    defaultModel: getDefaultModel(),
    overrides: readOverrides(),
    maxOutputTokens: getMaxOutputTokens(),
    autoFallback: getAutoFallback(),
    autoMemory: getAutoMemory(),
    autoSaveWords: getAutoSaveWords(),
  };
}

export function applySyncedAiSettings(s: SyncedAiSettings | null | undefined) {
  if (typeof window === "undefined" || !s) return;
  if (s.defaultModel && typeof s.defaultModel === "string") {
    localStorage.setItem(MODEL_KEY, s.defaultModel);
  }
  if (s.overrides && typeof s.overrides === "object") {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(s.overrides));
    if (s.overrides.mnemonics) {
      localStorage.setItem(MNEMONIC_MODEL_KEY, s.overrides.mnemonics);
    } else {
      localStorage.removeItem(MNEMONIC_MODEL_KEY);
    }
  }
  if (
    typeof s.maxOutputTokens === "number" &&
    OUTPUT_TOKEN_OPTIONS.includes(
      s.maxOutputTokens as (typeof OUTPUT_TOKEN_OPTIONS)[number]
    )
  ) {
    localStorage.setItem(TOKENS_KEY, String(s.maxOutputTokens));
  }
  if (typeof s.autoFallback === "boolean") {
    localStorage.setItem(FALLBACK_KEY, s.autoFallback ? "1" : "0");
  }
  if (typeof s.autoMemory === "boolean") {
    localStorage.setItem(AUTO_MEMORY_KEY, s.autoMemory ? "1" : "0");
  }
  if (typeof s.autoSaveWords === "boolean") {
    localStorage.setItem(AUTOSAVE_KEY, s.autoSaveWords ? "1" : "0");
  }
}

export async function syncAiSettingsToServer(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await fetch("/api/settings/ai", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(exportAiSettings()),
    });
  } catch {
    // non-fatal: localStorage still holds the source of truth offline
  }
}

export async function hydrateAiSettingsFromServer(): Promise<SyncedAiSettings | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/settings/ai");
    if (!res.ok) return null;
    const data = (await res.json()) as { settings?: SyncedAiSettings | null };
    if (data?.settings) {
      applySyncedAiSettings(data.settings);
      return data.settings;
    }
  } catch {
    // offline or unauthenticated
  }
  return null;
}
