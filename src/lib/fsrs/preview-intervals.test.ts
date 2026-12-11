import { describe, expect, it } from "vitest";
import { formatIntervalPreview, previewCardIntervals } from "./preview-intervals";

describe("preview-intervals", () => {
  it("formats intervals into compact time labels", () => {
    expect(formatIntervalPreview(0, 0)).toBe("10m");
    expect(formatIntervalPreview(1, 1)).toBe("1d");
    expect(formatIntervalPreview(7, 2)).toBe("7d");
    expect(formatIntervalPreview(60, 3)).toBe("2mo");
    expect(formatIntervalPreview(365, 3)).toBe("1y");
  });

  it("computes increasing time-based previews for a brand new card", () => {
    const previews = previewCardIntervals({ id: "c1", status: "new" });
    expect(previews[0]).toBe("10m");
    expect(previews[1]).toMatch(/^\d+d$/);
    expect(previews[2]).toMatch(/^\d+d$/);
    expect(previews[3]).toMatch(/^\d+d$/);
  });

  it("scales intervals monotonically from grade 0 to 3", () => {
    const previews = previewCardIntervals({
      id: "c2",
      status: "learning",
      difficulty: 5,
      stability: 3,
      retrievability: 0.9,
      interval: 3,
      repetitions: 2,
      timesReviewed: 2,
      lastReviewedAt: new Date(Date.now() - 3 * 86400_000).toISOString(),
      nextReview: new Date().toISOString(),
    });
    expect(previews[0]).toBe("10m");
    expect(previews[1]).toMatch(/^\d+d$/);
    expect(previews[2]).toMatch(/^\d+d$/);
    expect(previews[3]).toMatch(/^\d+d$/);
  });
});
