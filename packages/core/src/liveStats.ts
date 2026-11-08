import { calculate } from "./calc.js";
import type { RideState } from "./ride.js";

/** The numbers the Ride screen shows beyond the latest sample, derived from the Ride File's state. */
export interface LiveStats {
  /** Moving time in seconds: one per recorded sample, so Paused time is excluded. */
  readonly elapsedSeconds: number;
  /** Seconds left in the Workout, 0 in cool-down. */
  readonly remainingSeconds: number;
  /** Average power over the samples so far, or null before the first. */
  readonly averagePower: number | null;
  readonly workKj: number;
  /** Load calculated from the power recorded so far, or null before the first sample. */
  readonly load: number | null;
  /** Load estimated from the Workout's planned targets, or null for a Workout with no planned watts. */
  readonly plannedLoad: number | null;
}

/** Uses the shared calculation module, so live Load matches Analysis for the same samples. */
export function liveStats(state: RideState): LiveStats {
  const ridden = calculate(
    state.samples.map((s) => s.power),
    state.ftp,
  );
  const planned = state.plan.watts
    ? calculate(state.plan.watts, state.ftp)
    : null;
  return {
    elapsedSeconds: state.samples.length,
    remainingSeconds: Math.max(
      0,
      state.plan.durationSeconds - state.workoutSeconds,
    ),
    averagePower: ridden?.averagePower ?? null,
    workKj: ridden?.workKj ?? 0,
    load: ridden?.load ?? null,
    plannedLoad: planned?.load ?? null,
  };
}
