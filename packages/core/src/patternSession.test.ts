import { describe, expect, it } from "vitest";
import {
  changePatternValues,
  PATTERNS,
  parseWorkout,
  patternEdited,
  regeneratePattern,
  startPattern,
} from "./index.js";

describe("Pattern session", () => {
  it("starting any Pattern gives a valid Workout", () => {
    for (const p of PATTERNS) {
      const { session, text } = startPattern(p.id);
      expect(parseWorkout(text).ok).toBe(true);
      expect(patternEdited(session, text)).toBe(false);
    }
  });

  it("regenerates live from a slider while the text is untouched", () => {
    const { session, text } = startPattern("intervals");
    const change = changePatternValues(session, text, { repeats: 10 });
    expect(change.kind).toBe("regenerated");
    if (change.kind !== "regenerated") return;
    expect(change.text).toContain("10x");
    expect(change.text).not.toBe(text);
    expect(patternEdited(change.session, change.text)).toBe(false);
  });

  it("asks before replacing once the Rider has edited by hand", () => {
    const { session, text } = startPattern("intervals");
    const edited = `${text}\n\n-5m 50%`;
    expect(patternEdited(session, edited)).toBe(true);
    expect(changePatternValues(session, edited, { repeats: 10 }).kind).toBe(
      "needs-confirmation",
    );
  });

  it("Regenerate replaces the edits with the Pattern's current numbers", () => {
    const { session, text } = startPattern("intervals");
    const edited = `${text}\n\n-5m 50%`;
    const pending = changePatternValues(session, edited, { repeats: 10 });
    if (pending.kind !== "needs-confirmation")
      throw new Error("expected confirmation");
    const done = regeneratePattern(pending.session);
    expect(done.text).toContain("10x");
    expect(done.text).not.toContain("-5m 50%");
    expect(patternEdited(done.session, done.text)).toBe(false);
  });
});
