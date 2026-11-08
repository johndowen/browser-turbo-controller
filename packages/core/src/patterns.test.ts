import { describe, expect, it } from "vitest";
import {
  formatWorkoutModel,
  generatePattern,
  PATTERNS,
  type PatternDefinition,
  type PatternValues,
  parseWorkout,
  parseWorkoutModel,
  planWorkout,
  resolvePatternValues,
} from "./index.js";

/** Min, default and max of every parameter on its own, plus all-min and all-max together. */
function cases(def: PatternDefinition): PatternValues[] {
  const out: PatternValues[] = [{}];
  const all = (pick: "min" | "max") =>
    Object.fromEntries(def.parameters.map((p) => [p.key, p[pick]]));
  out.push(all("min"), all("max"));
  for (const p of def.parameters) {
    out.push({ [p.key]: p.min }, { [p.key]: p.max });
  }
  return out;
}

describe("Patterns", () => {
  it("defines Intervals, Sweet spot, Over-unders, Ramp test and Endurance", () => {
    expect(PATTERNS.map((p) => p.name)).toEqual([
      "Intervals",
      "Sweet spot",
      "Over-unders",
      "Ramp test",
      "Endurance",
    ]);
  });

  it("gives every parameter a default inside its range", () => {
    for (const def of PATTERNS) {
      for (const p of def.parameters) {
        expect(p.min).toBeLessThan(p.max);
        expect(p.default).toBeGreaterThanOrEqual(p.min);
        expect(p.default).toBeLessThanOrEqual(p.max);
      }
    }
  });

  for (const def of PATTERNS) {
    describe(def.name, () => {
      it("generates a valid Workout across its whole parameter range", () => {
        for (const values of cases(def)) {
          const text = formatWorkoutModel(generatePattern(def.id, values));
          const parsed = parseWorkout(text);
          expect(parsed.ok, `${JSON.stringify(values)}\n${text}`).toBe(true);
          if (parsed.ok)
            expect(
              planWorkout(parsed.workout, 250).durationSeconds,
            ).toBeGreaterThan(0);
        }
      });

      it("never needs a nested repeat: the notation reads back as the same model", () => {
        for (const values of cases(def)) {
          const model = generatePattern(def.id, values);
          const back = parseWorkoutModel(formatWorkoutModel(model));
          expect(back.ok).toBe(true);
          if (back.ok) expect(back.model).toEqual(model);
        }
      });

      it("uses the defaults when given nothing", () => {
        expect(generatePattern(def.id)).toEqual(
          generatePattern(
            def.id,
            Object.fromEntries(def.parameters.map((p) => [p.key, p.default])),
          ),
        );
      });

      it("holds out-of-range values to the range", () => {
        const wild = Object.fromEntries(
          def.parameters.map((p) => [p.key, p.max * 10]),
        );
        const clamped = resolvePatternValues(def.id, wild);
        for (const p of def.parameters) expect(clamped[p.key]).toBe(p.max);
        const low = resolvePatternValues(
          def.id,
          Object.fromEntries(def.parameters.map((p) => [p.key, -5])),
        );
        for (const p of def.parameters) expect(low[p.key]).toBe(p.min);
      });
    });
  }

  it("Intervals repeats effort and rest the requested number of times", () => {
    const text = formatWorkoutModel(
      generatePattern("intervals", {
        repeats: 8,
        effortSeconds: 30,
        effortPercent: 150,
        restSeconds: 30,
        restPercent: 50,
      }),
    );
    expect(text).toContain("Intervals 8x\n-30s 150%\n-30s 50%");
  });

  it("Ramp test climbs by the step power each Step", () => {
    const model = generatePattern("ramp-test", {
      startPercent: 50,
      stepPercent: 5,
      stepSeconds: 60,
      steps: 4,
    });
    const targets = model.items.flatMap((i) =>
      i.kind === "step" && i.label === "Ramp test" && i.target.kind === "steady"
        ? [i.target.value]
        : [],
    );
    expect(targets).toEqual([50, 55, 60, 65]);
  });

  it("Endurance lasts its duration after the warmup", () => {
    const parsed = parseWorkout(
      formatWorkoutModel(
        generatePattern("endurance", { durationSeconds: 7200 }),
      ),
    );
    if (!parsed.ok) throw new Error("invalid");
    expect(planWorkout(parsed.workout, 250).durationSeconds).toBe(600 + 7200);
  });
});
