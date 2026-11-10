/**
 * Starter Workouts (see GLOSSARY.md): a curated, read-only set of Workouts
 * that ship with the app, grouped by goal and length. Each is written in the
 * ordinary Workout notation. Saving one into the Workout Library gives an
 * ordinary Workout (Library.saveStarterWorkout). Pure and DOM-free.
 */
import { calculate } from "./calc.js";
import { parseWorkout, planWorkout } from "./workout.js";

export const STARTER_GOALS = [
  "Recovery",
  "Endurance",
  "Sweet Spot",
  "Threshold",
  "VO2",
] as const;
export type StarterGoal = (typeof STARTER_GOALS)[number];

export const STARTER_LENGTHS = [30, 45, 60, 90] as const;
export type StarterLength = (typeof STARTER_LENGTHS)[number];

export interface StarterWorkout {
  readonly id: string;
  readonly name: string;
  readonly goal: StarterGoal;
  /** Nominal length in minutes; the notation lasts exactly this long. */
  readonly length: StarterLength;
  /** The Workout notation. */
  readonly text: string;
}

const warmup = (minutes: number) => `Warmup\n-${minutes}m ramp 45-75%\n\n`;
const cooldown = (minutes: number) => `Cooldown\n-${minutes}m ramp 55-40%\n`;
const steady = (label: string, minutes: number, percent: number) =>
  `${label}\n-${minutes}m ${percent}%\n\n`;
/** A repeat block of work then rest. */
const sets = (
  label: string,
  count: number,
  work: string,
  rest: string,
): string => `${label}\n${count}x\n-${work}\n-${rest}\n\n`;

const make = (
  goal: StarterGoal,
  length: StarterLength,
  name: string,
  text: string,
): StarterWorkout => ({
  id: `starter-${goal.toLowerCase().replace(/ /g, "-")}-${length}`,
  name,
  goal,
  length,
  text,
});

export const STARTER_WORKOUTS: readonly StarterWorkout[] = Object.freeze(
  [
    make(
      "Recovery",
      30,
      "Recovery Spin 30",
      `Warmup\n-5m ramp 40-50%\n\n${steady("Easy spin", 20, 50)}Cooldown\n-5m ramp 50-35%\n`,
    ),
    make(
      "Recovery",
      45,
      "Recovery Spin 45",
      `Warmup\n-5m ramp 40-50%\n\n${steady("Easy spin", 35, 52)}Cooldown\n-5m ramp 50-35%\n`,
    ),
    make(
      "Recovery",
      60,
      "Recovery Spin 60",
      `Warmup\n-5m ramp 40-50%\n\n${steady("Easy spin", 50, 55)}Cooldown\n-5m ramp 50-35%\n`,
    ),
    make(
      "Endurance",
      30,
      "Endurance 30",
      `Warmup\n-5m ramp 45-65%\n\n${steady("Endurance", 20, 68)}Cooldown\n-5m ramp 65-45%\n`,
    ),
    make(
      "Endurance",
      45,
      "Endurance 45",
      `Warmup\n-10m ramp 45-68%\n\n${steady("Endurance", 30, 70)}Cooldown\n-5m ramp 68-45%\n`,
    ),
    make(
      "Endurance",
      60,
      "Endurance 60",
      `Warmup\n-10m ramp 45-68%\n\n${steady("Endurance", 45, 70)}Cooldown\n-5m ramp 68-45%\n`,
    ),
    make(
      "Endurance",
      90,
      "Endurance 90",
      `Warmup\n-10m ramp 45-68%\n\n${steady("Endurance", 30, 68)}${steady("Steady endurance", 30, 72)}${steady("Endurance", 15, 68)}Cooldown\n-5m ramp 68-45%\n`,
    ),
    make(
      "Sweet Spot",
      30,
      "Sweet Spot 2x8",
      `${warmup(8)}${sets("Sweet Spot", 2, "8m 90%", "2m 55%")}${cooldown(2)}`,
    ),
    make(
      "Sweet Spot",
      45,
      "Sweet Spot 2x12",
      `${warmup(10)}${sets("Sweet Spot", 2, "12m 90%", "4m 55%")}${cooldown(3)}`,
    ),
    make(
      "Sweet Spot",
      60,
      "Sweet Spot 2x18",
      `${warmup(10)}${sets("Sweet Spot", 2, "18m 90%", "4m 55%")}${cooldown(6)}`,
    ),
    make(
      "Sweet Spot",
      90,
      "Sweet Spot 3x18",
      `${warmup(12)}${sets("Sweet Spot", 3, "18m 90%", "5m 55%")}${cooldown(9)}`,
    ),
    make(
      "Threshold",
      30,
      "Threshold 2x5",
      `${warmup(8)}${sets("Threshold", 2, "5m 100%", "3m 50%")}${cooldown(6)}`,
    ),
    make(
      "Threshold",
      45,
      "Threshold 3x6",
      `${warmup(10)}${sets("Threshold", 3, "6m 100%", "4m 50%")}${cooldown(5)}`,
    ),
    make(
      "Threshold",
      60,
      "Threshold 2x15",
      `${warmup(12)}${sets("Threshold", 2, "15m 98%", "5m 50%")}${cooldown(8)}`,
    ),
    make(
      "Threshold",
      90,
      "Threshold 3x15",
      `${warmup(15)}${sets("Threshold", 3, "15m 98%", "5m 50%")}${cooldown(15)}`,
    ),
    make(
      "VO2",
      30,
      "VO2 4x2",
      `${warmup(8)}${sets("VO2", 4, "2m 120%", "2m 45%")}${cooldown(6)}`,
    ),
    make(
      "VO2",
      45,
      "VO2 5x3",
      `${warmup(10)}${sets("VO2", 5, "3m 115%", "3m 45%")}${cooldown(5)}`,
    ),
    make(
      "VO2",
      60,
      "VO2 7x3",
      `${warmup(10)}${sets("VO2", 7, "3m 115%", "3m 45%")}${cooldown(8)}`,
    ),
  ].map((w) => Object.freeze(w)),
);

/** The Starter Workouts for a goal, in length order. */
export function startersByGoal(goal: StarterGoal): readonly StarterWorkout[] {
  return STARTER_WORKOUTS.filter((w) => w.goal === goal);
}

/** The Starter Workouts of a length, in goal order. */
export function startersByLength(
  length: StarterLength,
): readonly StarterWorkout[] {
  return STARTER_WORKOUTS.filter((w) => w.length === length);
}

export function findStarterWorkout(id: string): StarterWorkout | undefined {
  return STARTER_WORKOUTS.find((w) => w.id === id);
}

/** Any FTP works: Load is relative to FTP. */
const REFERENCE_FTP = 100;

export interface StarterSummary {
  readonly durationSeconds: number;
  /** Load is relative to FTP, so it is the same for every Rider. */
  readonly load: number;
}

/** Duration and estimated Load of a Starter Workout. */
export function summariseStarter(starter: StarterWorkout): StarterSummary {
  const parsed = parseWorkout(starter.text);
  if (!parsed.ok)
    throw new Error(`Starter Workout ${starter.id} does not parse`);
  const plan = planWorkout(parsed.workout, REFERENCE_FTP);
  const stats = calculate(plan.watts ?? [], REFERENCE_FTP);
  return { durationSeconds: plan.durationSeconds, load: stats?.load ?? 0 };
}
