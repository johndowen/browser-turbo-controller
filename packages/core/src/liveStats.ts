import { calculate } from "./calc.js";
import type { RideState } from "./ride.js";

export interface LiveStats {
  readonly elapsedSeconds: number;
  readonly remainingSeconds: number;
  readonly averagePower: number | null;
  readonly workKj: number;
  readonly load: number | null;
  readonly plannedLoad: number | null;
}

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
