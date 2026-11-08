import { describe, expect, it } from "vitest";
import {
  formatWorkoutModel,
  parseWorkout,
  parseWorkoutModel,
  type WorkoutModel,
} from "./index.js";

const model = (text: string): WorkoutModel => {
  const r = parseWorkoutModel(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.model;
};

const flat = (text: string) => {
  const r = parseWorkout(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.workout.steps.map(({ line: _l, ...rest }) => rest);
};

const SAMPLE = `Warmup
-10m ramp 30-80%
-1m30s 250w

Sets 10x
-20s 150%
-40s 50%

Cooldown
-5m ramp 200-100w
`;

describe("Workout notation to model and back", () => {
  it("keeps its meaning: the written text plans the same Steps", () => {
    expect(flat(formatWorkoutModel(model(SAMPLE)))).toEqual(flat(SAMPLE));
  });

  it("model to notation to model is identical", () => {
    const m = model(SAMPLE);
    expect(model(formatWorkoutModel(m))).toEqual(m);
  });

  it("keeps percent and watts units, labels, Ramps and repeat groups", () => {
    const m = model(SAMPLE);
    expect(m.items).toHaveLength(4);
    expect(m.items[0]).toMatchObject({
      label: "Warmup",
      target: { kind: "ramp", from: 30, to: 80, unit: "%" },
    });
    expect(m.items[1]).toMatchObject({
      target: { kind: "steady", value: 250, unit: "w" },
      durationSeconds: 90,
    });
    expect(m.items[2]).toMatchObject({
      kind: "repeat",
      label: "Sets",
      count: 10,
    });
    expect(m.items[3]).toMatchObject({
      label: "Cooldown",
      target: { kind: "ramp", unit: "w" },
    });
  });

  it("handles a repeat of one pass, back-to-back groups and Steps outside repeats", () => {
    const text = "Sets 1x\n-1m 100%\n\n2x\n-30s 120%\n\n-5m 50%\n";
    const m = model(text);
    expect(m.items.map((i) => i.kind)).toEqual(["repeat", "repeat", "step"]);
    expect(m.items[1]).toMatchObject({ label: "Sets", count: 2 });
    expect(model(formatWorkoutModel(m))).toEqual(m);
    expect(flat(formatWorkoutModel(m))).toEqual(flat(text));
  });

  it("reads hand-formatted text", () => {
    const m = model(
      "  warm up  \r\n- 5m   60%\r\n\r\n\r\n   Sets\r\n10x\r\n -  20s 150%\r\n-40s 50%",
    );
    expect(formatWorkoutModel(m)).toBe(
      "warm up\n-5m 60%\n\nSets 10x\n-20s 150%\n-40s 50%\n",
    );
  });

  it("writes durations compactly", () => {
    expect(formatWorkoutModel(model("-90m 50%\n-1h 50%\n-61s 50%"))).toBe(
      "-1h30m 50%\n-1h 50%\n-1m1s 50%\n",
    );
  });
});

describe("unparseable or unsupported text", () => {
  const errors = (text: string) => {
    const r = parseWorkoutModel(text);
    return r.ok ? [] : r.errors;
  };

  it("reports a bad Step with its line number", () => {
    expect(errors("Warmup\n-10m 58%\n-abc 50%")).toEqual([
      { line: 3, message: expect.stringContaining("not a duration") },
    ]);
  });

  it("reports a repeat inside a repeat with its line number", () => {
    const e = errors("Sets 3x\nInner 2x\n-1m 100%");
    expect(e).toEqual([
      { line: 2, message: expect.stringContaining("nested") },
    ]);
  });

  it("reports an empty repeat and an empty Workout", () => {
    expect(errors("3x\n\n-1m 50%")[0]).toMatchObject({ line: 1 });
    expect(errors("")).toEqual([
      { line: 1, message: "The Workout has no Steps" },
    ]);
  });
});
