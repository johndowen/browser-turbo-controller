/**
 * Planned Workouts (see GLOSSARY.md): a Workout placed on a date. A plan keeps
 * its own copy of the Workout's name and text, so it never follows later edits
 * to the Library Workout. Pure and DOM-free.
 */
import { calculate } from "./calc.js";
import { parseWorkout, planWorkout } from "./workout.js";

export interface PlannedWorkout {
  /** The day it is planned for, YYYY-MM-DD. At most one plan per date. */
  readonly date: string;
  readonly name: string;
  /** The Workout notation as it was when planned. */
  readonly text: string;
  /** Estimated Load from the Rider's FTP; null while the FTP or the text cannot give one. */
  readonly load: number | null;
}

export type PlanResult =
  | { readonly ok: true; readonly plan: PlannedWorkout }
  | {
      readonly ok: false;
      /** True when the date already has a plan and the Rider has not confirmed replacing it. */
      readonly occupied: boolean;
      readonly message: string;
    };

/** The Load a Workout would have for a Rider with this FTP, or null when unknown. */
export function estimatePlanLoad(
  text: string,
  ftp: number | null,
): number | null {
  if (ftp === null) return null;
  const parsed = parseWorkout(text);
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
