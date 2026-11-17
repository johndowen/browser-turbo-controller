import { describe, expect, it } from "vitest";
import { parseWorkout, planWorkout } from "./index.js";

const startOf = (text: string, thr: number | null = 180): number => {
  const parsed = parseWorkout(text, thr);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const target = parsed.workout.steps[0]?.target;
  if (target?.kind !== "steady") throw new Error("expected steady");
  return target.value;
};

describe("Heart-rate Step starting power scales with target heart rate", () => {
  it("Z1 to Z4 HR start at 50, 65, 83 and 98% of FTP", () => {
    expect([1, 2, 3, 4].map((z) => startOf(`-70m Z${z} HR`))).toEqual([
      50, 65, 83, 98,
    ]);
  });

  it("a target between two anchors starts on the straight line between them", () => {
    expect(startOf("-70m 89% LTHR")).toBeCloseTo(65 + (3.5 / 6.5) * 18, 5);
  });

  it("a target below the Z1 anchor starts at 50% and above the Z4 anchor at 98%", () => {
    expect(startOf("-70m 60% LTHR")).toBe(50);
    expect(startOf("-70m 99% LTHR")).toBe(98);
  });

  it("with a Threshold Heart Rate of 180, 140bpm and 150bpm start at different powers", () => {
    expect(startOf("-70m 150bpm")).toBeGreaterThan(startOf("-70m 140bpm"));
  });

  it("a bpm target with no Threshold Heart Rate starts at 65%", () => {
    expect(startOf("-70m 140bpm", null)).toBe(65);
  });

  it("the plan resolves a Heart-rate Step to the scaled starting watts", () => {
    const parsed = parseWorkout("-70m 150bpm", 180);
    if (!parsed.ok) throw new Error("parse");
    const plan = planWorkout(parsed.workout, 200);
    const watts = JSON.stringify(plan);
    expect(watts).toContain(String((startOf("-70m 150bpm") / 100) * 200));
  });
});
