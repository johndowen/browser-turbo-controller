import { type LapTableRow, lapTable } from "./lapTable.js";
import type { RideState } from "./ride.js";

export const STEP_COUNTDOWN_SECONDS = 5;

type StepKind = "warmup" | "cooldown" | "rest" | "interval";

function stepKind(row: LapTableRow): StepKind {
  if (row.recovery || /^\s*(recovery|rest)\b/i.test(row.label)) return "rest";
  if (/^\s*warm/i.test(row.label)) return "warmup";
  if (/^\s*cool/i.test(row.label)) return "cooldown";
  return "interval";
}

const isInterval = (row: LapTableRow | undefined) =>
  row !== undefined && !row.skipped && stepKind(row) === "interval";

export function stepCountdown(
  state: RideState,
  seconds: number = STEP_COUNTDOWN_SECONDS,
): number | null {
  if (state.phase !== "riding" && state.phase !== "paused") return null;
  if (state.workoutSeconds >= state.plan.durationSeconds) return null;
  const rows = lapTable(state);
  const current = rows.find((r) => r.status === "current");
  if (!current) return null;
  const left =
    current.startSeconds + current.durationSeconds - state.workoutSeconds;
  if (left <= 0 || left > seconds) return null;
  const next = rows[current.stepIndex + 1];
  return isInterval(current) || isInterval(next) ? left : null;
}
