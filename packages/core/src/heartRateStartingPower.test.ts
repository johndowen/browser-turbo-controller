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
  it("A `Z1 HR` target starts at 50% of FTP, as before.", () => {
    expect(startOf("-70m Z1 HR")).toBe(50);
  });

  it("A `Z2 HR` target starts at 65% of FTP, as before.", () => {
    expect(startOf("-70m Z2 HR")).toBe(65);
  });

  it("A `Z3 HR` target starts at 83% of FTP, as before.", () => {
    expect(startOf("-70m Z3 HR")).toBe(83);
  });

  it("A `Z4 HR` target starts at 98% of FTP, as before.", () => {
    expect(startOf("-70m Z4 HR")).toBe(98);
  });

  it("A target heart rate between two zone anchors starts at a power on the straight line between them.", () => {
    expect(startOf("-70m 89% LTHR")).toBeCloseTo(65 + (3.5 / 6.5) * 18, 5);
  });

  it("A target heart rate below the Z1 anchor starts at 50% of FTP.", () => {
    expect(startOf("-70m 60% LTHR")).toBe(50);
  });

  it("A target heart rate above the Z4 anchor starts at 98% of FTP.", () => {
    expect(startOf("-70m 99% LTHR")).toBe(98);
  });

  it("With a Threshold Heart Rate of 180, a `140bpm` target and a `150bpm` target start at different powers.", () => {
    expect(startOf("-70m 150bpm")).toBeGreaterThan(startOf("-70m 140bpm"));
  });

  it("A bpm target with no Threshold Heart Rate starts at 65% of FTP.", () => {
    expect(startOf("-70m 140bpm", null)).toBe(65);
  });

  it("The Workout graph, Main Zone and estimated Load use the scaled starting power.", () => {
    const parsed = parseWorkout("-70m 150bpm", 180);
    if (!parsed.ok) throw new Error("parse");
    const plan = planWorkout(parsed.workout, 200);
    const watts = JSON.stringify(plan);
    expect(watts).toContain(String((startOf("-70m 150bpm") / 100) * 200));
  });
});
