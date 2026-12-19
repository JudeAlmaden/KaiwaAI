import { describe, it, expect } from "vitest";
import {
  DEFAULT_WIDGET_CONFIG,
  isSameWidgetNativePayload,
  toWidgetNativePayload,
} from "./widget-config";

const learning = { maxLearningPool: 20, desiredRetention: 0.9 };

describe("widget-config native payload", () => {
  it("carries the widget config and the learning values", () => {
    const payload = toWidgetNativePayload(
      { deck: "kanji", includeNew: false, theme: "dark", showReading: false },
      { maxLearningPool: 40, desiredRetention: 0.85 }
    );
    expect(payload).toEqual({
      deck: "kanji",
      includeNew: false,
      theme: "dark",
      showReading: false,
      maxLearningPool: 40,
      desiredRetention: 0.85,
    });
  });

  it("says unchanged when every field is the same", () => {
    const a = toWidgetNativePayload(DEFAULT_WIDGET_CONFIG, learning);
    const b = toWidgetNativePayload({ ...DEFAULT_WIDGET_CONFIG }, { ...learning });
    expect(isSameWidgetNativePayload(a, b)).toBe(true);
  });

  it("says changed when a widget field changes", () => {
    const a = toWidgetNativePayload(DEFAULT_WIDGET_CONFIG, learning);
    const b = toWidgetNativePayload({ ...DEFAULT_WIDGET_CONFIG, deck: "vocab" }, learning);
    expect(isSameWidgetNativePayload(a, b)).toBe(false);
  });

  it("says changed when a learning value changes", () => {
    const a = toWidgetNativePayload(DEFAULT_WIDGET_CONFIG, learning);
    const b = toWidgetNativePayload(DEFAULT_WIDGET_CONFIG, {
      maxLearningPool: 30,
      desiredRetention: 0.9,
    });
    expect(isSameWidgetNativePayload(a, b)).toBe(false);
  });

  it("treats a missing previous payload as changed", () => {
    const next = toWidgetNativePayload(DEFAULT_WIDGET_CONFIG, learning);
    expect(isSameWidgetNativePayload(null, next)).toBe(false);
    expect(isSameWidgetNativePayload(undefined, next)).toBe(false);
  });
});
