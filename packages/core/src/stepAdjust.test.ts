import { describe, expect, it } from "vitest";
import {
  adjustStep,
  formatWorkoutModel,
  MAX_STEP_SECONDS,
  MIN_STEP_SECONDS,
  parseWorkout,
  parseWorkoutModel,
  passesAffected,
  planWorkout,
  setStepZone,
  stepPaths,
  type WorkoutModel,
} from "./index.js";

const model = (text: string): WorkoutModel => {
  const r = parseWorkoutModel(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.model;
};
const text = (m: WorkoutModel) => formatWorkoutModel(m);

describe("Step adjustments (drag and buttons)", () => {
  const base = model("Main\n-10m 60%\n-5m ramp 100-200w\n");

  it("adds and removes time and percent, writing notation", () => {
    expect(text(adjustStep(base, { item: 0 }, { seconds: 30 }, 250))).toContain(
      "-10m30s 60%",
    );
    expect(
      text(adjustStep(base, { item: 0 }, { seconds: -30, percent: 1 }, 250)),
    ).toContain("-9m30s 61%");
  });

  it("moves watts Steps and both ends of a Ramp by the same share of FTP", () => {
    expect(text(adjustStep(base, { item: 1 }, { percent: 2 }, 250))).toContain(
      "-5m ramp 105-205w",
    );
  });

  it("keeps time and power within limits", () => {
    expect(
      text(
        adjustStep(base, { item: 0 }, { seconds: -99999, percent: -999 }, 250),
      ),
    ).toContain(`-${MIN_STEP_SECONDS}s 10%`);
    const huge = adjustStep(
      base,
      { item: 0 },
      { seconds: 1e9, percent: 999 },
      250,
    );
    expect(text(huge)).toContain(`-${MAX_STEP_SECONDS / 3600}h 300%`);
    // A Ramp keeps its shape when it hits the limit.
    expect(
      text(adjustStep(base, { item: 1 }, { percent: 999 }, 250)),
    ).toContain("ramp 650-750w");
  });

  it("Zone shortcuts put the Step in that Zone and keep a Ramp's shape", () => {
    expect(text(setStepZone(base, { item: 0 }, 3, 250))).toContain("-10m 98%");
    expect(text(setStepZone(base, { item: 1 }, 0, 250))).toContain(
      "ramp 75-175w",
    );
  });

  it("an edit inside a repeat changes every pass and says how many", () => {
    const m = model("Sets 4x\n-1m 110%\n-1m 55%\n");
    expect(passesAffected(m, { item: 0, inner: 0 })).toBe(4);
    expect(passesAffected(base, { item: 0 })).toBe(1);
    const edited = adjustStep(m, { item: 0, inner: 0 }, { percent: 5 }, 250);
    const parsed = parseWorkout(text(edited));
    if (!parsed.ok) throw new Error("invalid");
    expect(
      planWorkout(parsed.workout, 250).steps.filter(
        (s) => s.target.kind === "steady" && s.target.value === 115,
      ),
    ).toHaveLength(4);
  });

  it("lists Steps in playing order with repeat passes unrolled", () => {
    const m = model("Sets 2x\n-1m 110%\n-1m 55%\n\nEnd\n-5m 50%\n");
    expect(stepPaths(m)).toEqual([
      { item: 0, inner: 0 },
      { item: 0, inner: 1 },
      { item: 0, inner: 0 },
      { item: 0, inner: 1 },
      { item: 1 },
    ]);
  });
});
