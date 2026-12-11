import { describe, expect, it } from "vitest";
import { gradeFromRecallMs } from "./recall-grade";

describe("gradeFromRecallMs", () => {
  it("grades <2.5s as Easy, 2.5-5s as Good, >5s as Hard for jp-to-en", () => {
    expect(gradeFromRecallMs({ elapsedMs: 1800 })).toBe(3);
    expect(gradeFromRecallMs({ elapsedMs: 2500 })).toBe(2);
    expect(gradeFromRecallMs({ elapsedMs: 5000 })).toBe(2);
    expect(gradeFromRecallMs({ elapsedMs: 5500 })).toBe(1);
  });

  it("gives +2s grace for en-to-jp production cards (<4.5s Easy, 4.5-7s Good, >7s Hard)", () => {
    expect(gradeFromRecallMs({ elapsedMs: 4000, direction: "en-to-jp" })).toBe(3);
    expect(gradeFromRecallMs({ elapsedMs: 6500, direction: "en-to-jp" })).toBe(2);
    expect(gradeFromRecallMs({ elapsedMs: 7500, direction: "en-to-jp" })).toBe(1);
  });

  it("caps grade at Hard when hint was used or Good/Easy are disabled", () => {
    expect(gradeFromRecallMs({ elapsedMs: 1500, usedHint: true })).toBe(1);
    expect(gradeFromRecallMs({ elapsedMs: 1500, disabledGrades: [2, 3] })).toBe(1);
  });
});
