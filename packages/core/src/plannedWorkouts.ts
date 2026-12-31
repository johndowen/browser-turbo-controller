import { calculate } from "./calc.js";
import { parseWorkout, planWorkout } from "./workout.js";

export interface PlannedWorkout {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number | null;
  readonly createdWith?: string | null;
  readonly planName?: string | null;
}

export type PlanResult =
  | { readonly ok: true; readonly plan: PlannedWorkout }
  | {
      readonly ok: false;
      readonly occupied: boolean;
      readonly message: string;
    };

export function estimatePlanLoad(
  text: string,
  ftp: number | null,
  thresholdHeartRate: number | null = null,
): number | null {
  if (ftp === null) return null;
  const parsed = parseWorkout(text, thresholdHeartRate);
  if (!parsed.ok) return null;
  const plan = planWorkout(parsed.workout, ftp);
  return calculate(plan.watts ?? [], ftp)?.load ?? null;
}

export const byPlanDate = (a: PlannedWorkout, b: PlannedWorkout) =>
  a.date.localeCompare(b.date);

export const BAD_PLAN_DATE = "The date must be a real date written YYYY-MM-DD";
export const OCCUPIED_PLAN_DATE = "That day already has a Planned Workout";

export const planRefused = (message: string, occupied = false): PlanResult => ({
  ok: false,
  occupied,
  message,
});
