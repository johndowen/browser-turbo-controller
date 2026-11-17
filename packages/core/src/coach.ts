import { lapTable } from "./lapTable.js";
import type { RideState } from "./ride.js";

export const HEADS_UP_SECONDS = 10;

export interface CoachCue {
  readonly stepIndex: number;
  readonly text: string;
}

function length(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const m = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return rest === 0 ? m : `${m} ${rest} seconds`;
}

export function coachHeadsUp(
  state: RideState,
  announced: ReadonlySet<number>,
): CoachCue | null {
  if (state.phase !== "riding") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds) return null;
  const rows = lapTable(state);
  const current = rows.find((r) => r.status === "current");
  const next = current ? rows[current.stepIndex + 1] : undefined;
  if (!current || !next || announced.has(next.stepIndex)) return null;
  const left =
    current.startSeconds + current.durationSeconds - state.workoutSeconds;
  if (left > HEADS_UP_SECONDS || left <= 0) return null;
  const target =
    next.targetFromWatts === next.targetToWatts
      ? `${next.targetFromWatts} watts`
      : `${next.targetFromWatts} to ${next.targetToWatts} watts`;
  return {
    stepIndex: next.stepIndex,
    text: `Next: ${length(next.durationSeconds)} at ${target}`,
  };
}
