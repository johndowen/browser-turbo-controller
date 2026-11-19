import { describe, expect, it } from "vitest";
import { coachClipId, coachClipLines, coachClipPath } from "./coachClips.js";
import { COACH_STYLES } from "./coachPhrases.js";

describe("Coach clips", () => {
  it("lists a clip for every phrase-bank line of a style, expanding countdown marks", () => {
    for (const { value } of COACH_STYLES) {
      const lines = coachClipLines(value);
      expect(lines.length).toBeGreaterThan(50);
      expect(lines.some((l) => l.text.includes("Thirty seconds"))).toBe(true);
      expect(lines.some((l) => l.text.includes("{n}"))).toBe(false);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
    }
  });
  it("names a clip by its text", () => {
    expect(coachClipId("Hi")).toBe(coachClipId("Hi"));
    expect(coachClipId("Hi")).not.toBe(coachClipId("Ho"));
    expect(coachClipPath("Hi")).toBe(`coach/${coachClipId("Hi")}.mp3`);
  });
});
