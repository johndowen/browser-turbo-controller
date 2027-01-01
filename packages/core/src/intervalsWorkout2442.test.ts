import { expect, it } from "vitest";
import { parseWorkout, planWorkout, type Workout } from "./workout.js";

const mod: { intervalsWorkoutText?: (w: Workout) => string } = await import(
  "./intervalsWorkout.js"
).catch(() => ({}));

function load(text: string) {
  const r = parseWorkout(text);
  if (!r.ok) throw new Error("parse");
  return r.workout;
}

it("2442-S1 a ramp, a repeat and a Z2 HR Step become intervals.icu text", () => {
  const w = load(
    "Warm up\n-10m ramp 50-75%\n\nMain set 5x\n-3m 105%\n-2m 55%\n\nSteady\n-20m Z2 HR\n-5m 50%",
  );
  expect(mod.intervalsWorkoutText?.(w)).toBe(
    "- 10m ramp 50-75%\n\n5x\n- 3m 105%\n- 2m 55%\n\n- 20m 65%\n- 5m 50%",
  );
  expect(w.steps.length).toBe(13);
  expect(planWorkout(w, null).durationSeconds).toBe(3600);
});

it("2442-S2 two repeats side by side stay two blocks", () => {
  const w = load(
    "-1m30s 250w\n\n3x\n-30s 120%\n-30s 50%\n\n2x\n-1m ramp 100-200w\n\n-10m 89% LTHR",
  );
  expect(mod.intervalsWorkoutText?.(w)).toBe(
    "- 1m30s 250w\n\n3x\n- 30s 120%\n- 30s 50%\n\n2x\n- 1m ramp 100-200w\n\n- 10m 75%",
  );
  expect(planWorkout(w, null).durationSeconds).toBe(990);
});
