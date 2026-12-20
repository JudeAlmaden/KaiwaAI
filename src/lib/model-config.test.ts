import { describe, it, expect, beforeEach, vi } from "vitest";

// jsdom-free localStorage stub
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});
vi.stubGlobal("window", {});

import {
  MODELS,
  DEFAULT_MODEL,
  DEFAULT_EMBEDDING_MODEL,
  SERVER_DEFAULT_MODEL,
  DEFAULT_MAX_OUTPUT_TOKENS,
  OUTPUT_TOKEN_OPTIONS,
  MAX_FALLBACK_MODELS,
  getModel,
  setModel,
  getDefaultModel,
  setDefaultModel,
  getEndpointModel,
  getEndpointOverride,
  setEndpointModel,
  endpointFallbackOrder,
  parseGeminiModelsResponse,
  parseGeminiEmbeddingModels,
  resolveServerAiModel,
  exportAiSettings,
  applySyncedAiSettings,
  getAutoSaveWords,
  setAutoSaveWords,
  formatTokenCount,
  getAvailableModels,
  markModelRateLimited,
  isModelRateLimited,
  clearRateLimitCooldowns,
  getMaxOutputTokens,
  setMaxOutputTokens,
  getAutoFallback,
  setAutoFallback,
  modelFallbackOrder,
  getMnemonicModel,
  setMnemonicModel,
} from "./model-config";

describe("model-config", () => {
  beforeEach(() => {
    store.clear();
    clearRateLimitCooldowns();
  });

  it("the default model is one of the registered models", () => {
    expect(MODELS.some((m) => m.id === DEFAULT_MODEL)).toBe(true);
  });

  it("every model has a unique id", () => {
    const ids = MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns the default when nothing is stored", () => {
    expect(getModel()).toBe(DEFAULT_MODEL);
  });

  it("persists and reads back a valid model", () => {
    setModel("gemini-2.5-flash-lite");
    expect(getModel()).toBe("gemini-2.5-flash-lite");
  });

  it("ignores an unknown stored model and falls back to default", () => {
    store.set("kaiwa_gemini_model", "totally-fake-model");
    expect(getModel()).toBe(DEFAULT_MODEL);
  });

  it("defaults and validates output tokens", () => {
    expect(getMaxOutputTokens()).toBe(DEFAULT_MAX_OUTPUT_TOKENS);
    setMaxOutputTokens(OUTPUT_TOKEN_OPTIONS[0]);
    expect(getMaxOutputTokens()).toBe(OUTPUT_TOKEN_OPTIONS[0]);
    store.set("kaiwa_max_output_tokens", "99999");
    expect(getMaxOutputTokens()).toBe(DEFAULT_MAX_OUTPUT_TOKENS);
  });

  it("auto-fallback is on by default and can be toggled", () => {
    expect(getAutoFallback()).toBe(true);
    setAutoFallback(false);
    expect(getAutoFallback()).toBe(false);
  });

  it("uses the chat model for mnemonics until an override is set", () => {
    setModel("gemini-3-flash");
    expect(getMnemonicModel()).toBe("gemini-3-flash");
  });

  it("persists an independent mnemonic model", () => {
    setModel("gemini-3-flash");
    setMnemonicModel("gemini-2.5-flash-lite");
    expect(getMnemonicModel()).toBe("gemini-2.5-flash-lite");
    expect(getModel()).toBe("gemini-3-flash");
  });

  it("clears the mnemonic override back to the chat model", () => {
    setModel("gemini-3-flash");
    setMnemonicModel("gemini-2.5-flash-lite");
    setMnemonicModel("");
    expect(getMnemonicModel()).toBe("gemini-3-flash");
  });

  it("ignores an unknown stored mnemonic model", () => {
    store.set("kaiwa_mnemonic_model", "fake-model");
    expect(getMnemonicModel()).toBe(getModel());
  });

  it("can build a fallback order for a specific model", () => {
    const order = modelFallbackOrder("gemini-2.5-flash-lite");
    expect(order[0]).toBe("gemini-2.5-flash-lite");
    expect(order).toHaveLength(MODELS.length);
  });

  it("fallback order puts the chosen model first, then others by fallbackRank", () => {
    setModel("gemini-3-flash");
    const order = modelFallbackOrder();
    expect(order[0]).toBe("gemini-3-flash");
    expect(order).toHaveLength(MODELS.length);
    // chosen model appears exactly once
    expect(order.filter((m) => m === "gemini-3-flash")).toHaveLength(1);
    // 500-RPD Lite models come before 20-RPD models in fallback
    expect(order[1]).toBe("gemini-3.5-flash-lite");
    expect(order[2]).toBe("gemini-3.1-flash-lite");
  });

  it("endpointFallbackOrder starts with the endpoint override or default model", () => {
    setModel("gemini-4-hydrogen");
    setEndpointModel("lookup", "gemini-3.5-flash-lite");
    const order = endpointFallbackOrder("lookup");
    expect(order[0]).toBe("gemini-3.5-flash-lite");
    expect(order).toHaveLength(MODELS.length);
  });

  it("parses and filters Google /v1beta/models responses", () => {
    const parsed = parseGeminiModelsResponse({
      models: [
        {
          name: "models/gemini-3.1-flash-lite",
          displayName: "Gemini 3.1 Flash-Lite",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-3.1-flash-lite-preview",
          displayName: "Gemini 3.1 Flash-Lite Preview",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-4.5-pro-preview",
          displayName: "Gemini 4.5 Pro Preview",
          description: "Next-gen reasoning model",
          supportedGenerationMethods: ["generateContent", "countTokens"],
          inputTokenLimit: 1048576,
          outputTokenLimit: 65536,
          thinking: true,
        },
        {
          name: "models/text-embedding-004",
          displayName: "Embedding",
          supportedGenerationMethods: ["embedContent"],
        },
        {
          name: "models/gemini-2.5-flash-tts",
          displayName: "TTS",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-2.0-flash",
          displayName: "Legacy 2.0",
          supportedGenerationMethods: ["generateContent"],
        },
        {
          name: "models/gemini-2.5-flash-001",
          displayName: "Pinned Snapshot",
          supportedGenerationMethods: ["generateContent"],
        },
      ],
    });

    const ids = parsed.map((m) => m.id);
    expect(ids).toContain("gemini-3.1-flash-lite");
    expect(ids).toContain("gemini-3.1-flash-lite-preview");
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("gemini-4.5-pro-preview");
    expect(ids).not.toContain("text-embedding-004");
    expect(ids).not.toContain("gemini-2.5-flash-tts");
    expect(ids).not.toContain("gemini-2.0-flash");
    expect(ids).not.toContain("gemini-2.5-flash-001");

    const pro = parsed.find((m) => m.id === "gemini-4.5-pro-preview")!;
    expect(pro.tier).toBe("pro");
    expect(pro.preview).toBe(true);
    expect(pro.inputTokenLimit).toBe(1048576);
    expect(pro.outputTokenLimit).toBe(65536);
    expect(pro.thinking).toBe(true);
    expect(formatTokenCount(pro.inputTokenLimit)).toBe("1M");
    expect(formatTokenCount(pro.outputTokenLimit)).toBe("66K");
  });

  it("supports per-endpoint overrides and falls back to default model", () => {
    setDefaultModel("gemini-3-flash");
    expect(getDefaultModel()).toBe("gemini-3-flash");
    expect(getEndpointModel("chat")).toBe("gemini-3-flash");
    expect(getEndpointOverride("chat")).toBeNull();

    setEndpointModel("chat", "gemini-4-hydrogen");
    expect(getEndpointModel("chat")).toBe("gemini-4-hydrogen");
    expect(getEndpointModel("lookup")).toBe("gemini-3-flash");

    setEndpointModel("chat", null);
    expect(getEndpointModel("chat")).toBe("gemini-3-flash");
  });

  it("caps fallback order at MAX_FALLBACK_MODELS even with many cached models", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `gemini-9.${i}-flash`,
      label: `Gemini 9.${i}`,
      blurb: "Test",
      tier: "balanced" as const,
      fallbackRank: i,
    }));
    store.set("kaiwa_available_models_v4", JSON.stringify({ models: many, updatedAt: Date.now() }));
    expect(getAvailableModels()).toHaveLength(12);
    expect(endpointFallbackOrder("chat")).toHaveLength(MAX_FALLBACK_MODELS);
  });

  it("tracks in-memory rate-limit cooldowns", () => {
    expect(isModelRateLimited("gemini-3-flash", "k1")).toBe(false);
    markModelRateLimited("gemini-3-flash", "k1", 60_000);
    expect(isModelRateLimited("gemini-3-flash", "k1")).toBe(true);
    expect(isModelRateLimited("gemini-3-flash", "k2")).toBe(false);
  });

  it("parses embedding-capable models and puts DEFAULT_EMBEDDING_MODEL first", () => {
    const embeddings = parseGeminiEmbeddingModels({
      models: [
        {
          name: "models/text-embedding-004",
          displayName: "Text Embedding 004",
          supportedGenerationMethods: ["embedContent"],
          inputTokenLimit: 2048,
        },
        {
          name: "models/gemini-embedding-001",
          displayName: "Gemini Embedding 001",
          supportedGenerationMethods: ["embedContent"],
          inputTokenLimit: 2048,
        },
        {
          name: "models/gemini-3-flash",
          displayName: "Gemini 3 Flash",
          supportedGenerationMethods: ["generateContent"],
        },
      ],
    });
    expect(embeddings).toHaveLength(2);
    expect(embeddings[0].id).toBe(DEFAULT_EMBEDDING_MODEL);
    expect(embeddings[1].id).toBe("text-embedding-004");
  });

  it("resolves server AI model from User.aiSettings with fallback", () => {
    expect(resolveServerAiModel(null, "chat")).toBe(SERVER_DEFAULT_MODEL);
    expect(resolveServerAiModel("not-json", "chat")).toBe(SERVER_DEFAULT_MODEL);

    const raw = JSON.stringify({
      defaultModel: "gemini-3.5-flash-lite",
      overrides: { chat: "gemini-4-hydrogen" },
    });
    expect(resolveServerAiModel(raw, "chat")).toBe("gemini-4-hydrogen");
    expect(resolveServerAiModel(raw, "summary")).toBe("gemini-3.5-flash-lite");
  });

  it("exports and applies autoSaveWords in synced AI settings", () => {
    setAutoSaveWords(true);
    const exported = exportAiSettings();
    expect(exported.autoSaveWords).toBe(true);

    store.clear();
    expect(getAutoSaveWords()).toBe(false);
    applySyncedAiSettings(exported);
    expect(getAutoSaveWords()).toBe(true);
  });
});
