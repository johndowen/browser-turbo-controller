import { COACH_TUNING } from "./coachSettings.js";
import { type LapTableRow, lapTable } from "./lapTable.js";
import type { RideState } from "./ride.js";

export const STEP_COUNTDOWN_SECONDS = 5;

const isHard = (row: LapTableRow | undefined) =>
  row !== undefined &&
  !row.skipped &&
  row.targetToPercent >= COACH_TUNING.hardStepFromPercentOfFtp;

export function stepCountdown(
  state: RideState,
  seconds: number = STEP_COUNTDOWN_SECONDS,
): number | null {
  if (state.phase !== "riding") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds) return null;
  const rows = lapTable(state);
  const current = rows.find((r) => r.status === "current");
  if (!current) return null;
  const left =
    current.startSeconds + current.durationSeconds - state.workoutSeconds;
  if (left <= 0 || left > seconds) return null;
  const next = rows[current.stepIndex + 1];
  return isHard(current) || isHard(next) ? left : null;
}
