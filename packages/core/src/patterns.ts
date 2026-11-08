// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * Patterns: templates that generate the Steps of a Workout from a few numbers
 * (see GLOSSARY.md). Each Pattern defines its parameters with a default and a
 * range, and returns a WorkoutModel that is an ordinary Workout. Output only
 * uses single-level repeat groups, so it always converts to valid notation.
 * Pure and DOM-free.
 */
import type {
  ModelItem,
  ModelStepInRepeat,
  WorkoutModel,
} from "./workoutModel.js";

export type PatternId =
  | "intervals"
  | "sweet-spot"
  | "over-unders"
  | "ramp-test"
  | "endurance";

export interface PatternParameter {
  readonly key: string;
  readonly label: string;
  readonly unit: "x" | "s" | "%";
  readonly default: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export interface PatternDefinition {
  readonly id: PatternId;
  readonly name: string;
  readonly parameters: readonly PatternParameter[];
}

export type PatternValues = Readonly<Record<string, number>>;

const param = (
  key: string,
  label: string,
  unit: PatternParameter["unit"],
  def: number,
  min: number,
  max: number,
  step: number,
): PatternParameter => ({ key, label, unit, default: def, min, max, step });

export const PATTERNS: readonly PatternDefinition[] = [
  {
    id: "intervals",
    name: "Intervals",
    parameters: [
      param("repeats", "Repeats", "x", 6, 1, 30, 1),
      param("effortSeconds", "Effort time", "s", 180, 10, 1800, 5),
      param("effortPercent", "Effort power", "%", 110, 80, 200, 1),
      param("restSeconds", "Rest time", "s", 180, 10, 1800, 5),
      param("restPercent", "Rest power", "%", 50, 30, 65, 1),
    ],
  },
  {
    id: "sweet-spot",
    name: "Sweet spot",
    parameters: [
      param("repeats", "Repeats", "x", 3, 1, 8, 1),
      param("effortSeconds", "Effort time", "s", 900, 300, 2400, 60),
      param("effortPercent", "Effort power", "%", 90, 84, 97, 1),
      param("restSeconds", "Rest time", "s", 300, 60, 900, 30),
    ],
  },
  {
    id: "over-unders",
    name: "Over-unders",
    parameters: [
      param("repeats", "Repeats", "x", 6, 1, 20, 1),
      param("underSeconds", "Under time", "s", 120, 30, 600, 10),
      param("underPercent", "Under power", "%", 90, 80, 100, 1),
      param("overSeconds", "Over time", "s", 60, 30, 600, 10),
      param("overPercent", "Over power", "%", 105, 100, 130, 1),
    ],
  },
  {
    id: "ramp-test",
    name: "Ramp test",
    parameters: [
      param("startPercent", "Start power", "%", 50, 30, 80, 1),
      param("stepPercent", "Power increase per Step", "%", 5, 1, 15, 1),
      param("stepSeconds", "Step time", "s", 60, 30, 300, 10),
      param("steps", "Steps", "x", 15, 3, 30, 1),
    ],
  },
  {
    id: "endurance",
    name: "Endurance",
    parameters: [
      param("durationSeconds", "Duration", "s", 3600, 600, 28800, 60),
      param("effortPercent", "Power", "%", 65, 45, 75, 1),
    ],
  },
];

export function patternDefinition(id: PatternId): PatternDefinition {
  const found = PATTERNS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown Pattern: ${id}`);
  return found;
}

/** Every parameter's value: the one given, rounded to its step and held to its range, else its default. */
export function resolvePatternValues(
  id: PatternId,
  values: PatternValues = {},
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of patternDefinition(id).parameters) {
    const given = values[p.key];
    if (given === undefined || !Number.isFinite(given)) {
      out[p.key] = p.default;
      continue;
    }
    const snapped = p.min + Math.round((given - p.min) / p.step) * p.step;
    out[p.key] = Math.min(p.max, Math.max(p.min, snapped));
  }
  return out;
}

const steady = (durationSeconds: number, value: number): ModelStepInRepeat => ({
  kind: "step",
  durationSeconds,
  target: { kind: "steady", value, unit: "%" },
});

const ramp = (
  durationSeconds: number,
  from: number,
  to: number,
): ModelStepInRepeat => ({
  kind: "step",
  durationSeconds,
  target: { kind: "ramp", from, to, unit: "%" },
});

const WARMUP_SECONDS = 600;
const COOLDOWN_SECONDS = 300;
const SWEET_SPOT_REST_PERCENT = 55;

const warmup = (): ModelItem => ({
  ...ramp(WARMUP_SECONDS, 40, 70),
  label: "Warmup",
});
const cooldown = (): ModelItem => ({
  ...ramp(COOLDOWN_SECONDS, 60, 40),
  label: "Cooldown",
});
const group = (
  label: string,
  count: number,
  steps: ModelStepInRepeat[],
): ModelItem => ({
  kind: "repeat",
  label,
  count,
  steps,
});

export function generatePattern(
  id: PatternId,
  values: PatternValues = {},
): WorkoutModel {
  const v = resolvePatternValues(id, values);
  const items: ModelItem[] = [];
  switch (id) {
    case "intervals":
      items.push(
        warmup(),
        group("Intervals", v.repeats!, [
          steady(v.effortSeconds!, v.effortPercent!),
          steady(v.restSeconds!, v.restPercent!),
        ]),
        cooldown(),
      );
      break;
    case "sweet-spot":
      items.push(
        warmup(),
        group("Sweet spot", v.repeats!, [
          steady(v.effortSeconds!, v.effortPercent!),
          steady(v.restSeconds!, SWEET_SPOT_REST_PERCENT),
        ]),
        cooldown(),
      );
      break;
    case "over-unders":
      items.push(
        warmup(),
        group("Over-unders", v.repeats!, [
          steady(v.underSeconds!, v.underPercent!),
          steady(v.overSeconds!, v.overPercent!),
        ]),
        cooldown(),
      );
      break;
    case "ramp-test":
      items.push(warmup());
      for (let i = 0; i < v.steps!; i++) {
        items.push({
          ...steady(v.stepSeconds!, v.startPercent! + i * v.stepPercent!),
          label: "Ramp test",
        });
      }
      items.push(cooldown());
      break;
    case "endurance":
      items.push(
        { ...ramp(WARMUP_SECONDS, 40, v.effortPercent!), label: "Warmup" },
        { ...steady(v.durationSeconds!, v.effortPercent!), label: "Endurance" },
      );
      break;
  }
  return { items };
}
