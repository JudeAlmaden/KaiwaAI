import { describe, it, expect } from "vitest";
import {
  extractRecallTerms,
  rankRecallItems,
  scoreRecallMatch,
  truncateRecallText,
} from "./chat-recall";

describe("chat-recall", () => {
  it("extracts both English and Japanese terms", () => {
    const terms = extractRecallTerms("今日は約束について話したいです about ramen");
    expect(terms).toContain("約束");
    expect(terms).toContain("ramen");
    expect(terms).not.toContain("about");
  });

  it("scores and ranks recall items with boosts", () => {
    const terms = extractRecallTerms("kyoto trip");
    const items = rankRecallItems([
      {
        sourceType: "memory",
        content: "User wants to visit Kyoto in spring",
        score: scoreRecallMatch("User wants to visit Kyoto in spring", terms, 0),
      },
      {
        sourceType: "self_story",
        content: "Kai got lost on a trip to Kyoto",
        score: scoreRecallMatch("Kai got lost on a trip to Kyoto", terms, 0.25),
      },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0].sourceType).toBe("self_story");
  });

  it("truncates long recall content cleanly", () => {
    const long = "a".repeat(250);
    const out = truncateRecallText(long, 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith("…")).toBe(true);
  });
});
