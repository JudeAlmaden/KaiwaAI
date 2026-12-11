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
  DEFAULT_MAX_OUTPUT_TOKENS,
  OUTPUT_TOKEN_OPTIONS,
  getModel,
  setModel,
  getMaxOutputTokens,
  setMaxOutputTokens,
  getAutoFallback,
  setAutoFallback,
  modelFallbackOrder,
  utilityFallbackOrder,
  UTILITY_DEFAULT_MODEL,
  getMnemonicModel,
  setMnemonicModel,
} from "./model-config";

describe("model-config", () => {
  beforeEach(() => store.clear());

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

  it("utilityFallbackOrder starts with UTILITY_DEFAULT_MODEL regardless of chat model", () => {
    setModel("gemini-4-hydrogen");
    const order = utilityFallbackOrder();
    expect(order[0]).toBe(UTILITY_DEFAULT_MODEL);
    expect(order).toHaveLength(MODELS.length);
  });
});
