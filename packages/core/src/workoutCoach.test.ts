import { describe, expect, it } from "vitest";
import {
  formatWorkoutModel,
  parseWorkout,
  parseWorkoutModel,
  planWorkout,
} from "./index.js";

const SCRIPTED = `Main
-10m 100%
> start "Settle in"
> halfway "Halfway there"
> after 30s "Find your rhythm"
> before 1m lastMinute
> every 2m "Keep it smooth"
> talk chatty
`;

const steps = (text: string) => {
  const r = parseWorkout(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.workout;
};

describe("Coach syntax in the workout text", () => {
  it("reads every timing, own words and stock lines, and the Step's talkativeness", () => {
    const coach = steps(SCRIPTED).steps[0]?.coach;
    expect(coach?.talk).toBe("chatty");
    expect(coach?.cues.map((c) => c.when)).toEqual([
      { kind: "start" },
      { kind: "halfway" },
      { kind: "after", seconds: 30 },
      { kind: "before", seconds: 60 },
      { kind: "every", seconds: 120 },
    ]);
    expect(coach?.cues[0]?.say).toEqual({ kind: "words", text: "Settle in" });
    expect(coach?.cues[3]?.say).toEqual({ kind: "stock", line: "lastMinute" });
  });

  it("reads a workout-wide talkativeness written above the first Step", () => {
    const w = steps("> talk quiet\nMain\n-5m 90%\n");
    expect(w.talk).toBe("quiet");
    expect(planWorkout(w, 200).talk).toBe("quiet");
  });

  it("gives every repeat of a Step its Coach cues", () => {
    const w = steps('Sets 3x\n-1m 100%\n> start "Go"\n-1m 50%\n');
    const withCue = w.steps.filter((s) => s.coach);
    expect(withCue).toHaveLength(3);
  });

  it("leaves a workout with no Coach syntax exactly as it was", () => {
    const w = steps("Main\n-5m 90%\n");
    expect(w.steps[0]).not.toHaveProperty("coach");
    expect(w).not.toHaveProperty("talk");
    expect(planWorkout(w, 200).talk).toBeNull();
  });

  it("names the line of each mistake and keeps reading the rest", () => {
    const r = parseWorkout(
      `Main
-5m 90%
> sometimes "Hi"
> after 10m "Late"
> start Hello
> start "Fine"
-1m 120%
> talk loud
-2m 50%`,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5, 8]);
    expect(r.errors[1]?.message).toContain("does not fit");
    expect(r.errors[2]?.message).toContain("not a stock Coach line");
  });

  it("rejects a Coach line with no Step above it", () => {
    const r = parseWorkout('Main\n> start "Hi"\n-5m 90%');
    expect(r.ok).toBe(false);
  });

  it("does not attach Coach lines to an earlier Step when their Step line is wrong", () => {
    const r = parseWorkout('-5m 90%\n-5x 90%\n> start "Hi"');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.line)).toEqual([2, 3]);
  });
});

describe("Coach syntax in the workout model", () => {
  it("round-trips through the model, keeping cues and talkativeness", () => {
    const parsed = parseWorkoutModel(SCRIPTED);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const text = formatWorkoutModel(parsed.model);
    expect(steps(text)).toEqual(steps(SCRIPTED));
  });

  it("keeps the workout-wide talkativeness and repeat cues", () => {
    const text = '> talk quiet\n\nSets 2x\n-1m 100%\n> start "Go"\n-1m 50%\n';
    const parsed = parseWorkoutModel(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(steps(formatWorkoutModel(parsed.model))).toEqual(steps(text));
  });

  it("reports a mistake on its own line", () => {
    const parsed = parseWorkoutModel("-5m 90%\n> start Hello");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors[0]?.line).toBe(2);
  });

  it("formats a model with no Coach syntax as before", () => {
    const parsed = parseWorkoutModel("Main\n-5m 90%\n");
    if (!parsed.ok) throw new Error("parse");
    expect(formatWorkoutModel(parsed.model)).toBe("Main\n-5m 90%\n");
  });
});
