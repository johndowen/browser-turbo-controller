import { describe, expect, it } from "vitest";
import { lapPosition } from "./lapTable.js";
import { STARTER_WORKOUTS } from "./starterWorkouts.js";
import { parseWorkout, planWorkout } from "./workout.js";

const plan = (text: string) => {
  const r = parseWorkout(text);
  if (!r.ok) throw new Error("bad workout");
  return planWorkout(r.workout, 200);
};

describe("repeat recoveries", () => {
  it("names a rest Step in a repeat Recovery and keeps the work name", () => {
    const p = plan("VO2max 2x\n-4m 105%\n-3m 50%\n\nCool-down\n-5m 50%");
    expect(p.steps.map((s) => s.label)).toEqual([
      "VO2max",
      "Recovery",
      "VO2max",
      "Recovery",
      "Cool-down",
    ]);
    expect(p.steps.map((s) => s.recovery)).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("keeps targets and does not climb after the last recovery", () => {
    const p = plan(
      "VO2max 2x\n-4m 105%\n-3m 50%\n\nCool-down\n-5m ramp 60-40%",
    );
    expect(p.steps.map((s) => s.target)).toEqual([
      { kind: "steady", value: 105, unit: "%" },
      { kind: "steady", value: 50, unit: "%" },
      { kind: "steady", value: 105, unit: "%" },
      { kind: "steady", value: 50, unit: "%" },
      { kind: "ramp", from: 60, to: 40, unit: "%" },
    ]);
  });

  it("does not rename work Steps of a repeat of equal intensity", () => {
    const p = plan("Rounds 2x\n-1m 90%\n-1m 90%");
    expect(p.steps.every((s) => !s.recovery)).toBe(true);
  });

  it("every Starter Workout repeat names no recovery after its repeat", () => {
    for (const w of STARTER_WORKOUTS) {
      const r = parseWorkout(w.text);
      if (!r.ok) continue;
      for (const s of r.workout.steps)
        if (s.recovery) expect(s.label).toBe("Recovery");
    }
  });

  it("Lap counter counts each repeat once, not again for each recovery", () => {
    const p = plan("VO2max 4x\n-4m 105%\n-3m 50%");
    const rows = p.steps.map((s, stepIndex) => ({
      stepIndex,
      recovery: s.recovery,
    }));
    const position = (i: number) => lapPosition(rows, rows[i]);
    expect(position(0)).toBe("1 of 4");
    expect(position(1)).toBe("1 of 4");
    expect(position(2)).toBe("2 of 4");
    expect(position(7)).toBe("4 of 4");
  });
});
