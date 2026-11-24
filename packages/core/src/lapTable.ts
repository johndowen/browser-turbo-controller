// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { type HeartRateLapStats, heartRateLapStats } from "./heartRateLap.js";
import type { RideState } from "./ride.js";
import type { PlannedStep } from "./workout.js";

export interface LapTableRow extends HeartRateLapStats {
  readonly stepIndex: number;
  readonly label: string;
  readonly repetition: PlannedStep["repetition"];
  readonly recovery: boolean;
  readonly startSeconds: number;
  readonly durationSeconds: number;
  readonly elapsedSeconds: number | null;
  readonly targetFromWatts: number;
  readonly targetToWatts: number;
  readonly targetFromPercent: number;
  readonly targetToPercent: number;
  readonly status: "completed" | "current" | "upcoming";
  readonly skipped: boolean;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
}

const mean = (values: readonly number[]) =>
  values.length === 0
    ? null
    : values.reduce((a, b) => a + b, 0) / values.length;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function lapTable(state: RideState): LapTableRow[] {
  const total = state.plan.durationSeconds;
  const current =
    state.phase === "finished" || state.workoutSeconds >= total
      ? state.plan.steps.length
      : state.plan.stepAt[state.workoutSeconds]!;

  const samplesOf = (stepIndex: number) =>
    state.laps
      .filter((lap) => lap.kind !== "cooldown" && lap.stepIndex === stepIndex)
      .flatMap((lap) =>
        state.samples.slice(lap.firstSample, lap.firstSample + lap.sampleCount),
      );

  return state.plan.steps.map((step, stepIndex) => {
    const status =
      stepIndex < current
        ? "completed"
        : stepIndex === current
          ? "current"
          : "upcoming";
    const samples = status === "upcoming" ? [] : samplesOf(stepIndex);
    const adjustment =
      status === "completed" && samples.length > 0
        ? (mean(samples.map((s) => s.adjustment)) ?? 0)
        : state.adjustment;
    const factor = 1 + adjustment / 100;
    const [from, to] =
      step.target.kind === "ramp"
        ? [step.target.from, step.target.to]
        : [step.target.value, step.target.value];
    const toPercent = (v: number) =>
      step.target.unit === "w" ? (v / state.ftp) * 100 : v;
    const toWatts = (v: number) =>
      step.target.unit === "w" ? v : (v * state.ftp) / 100;
    return {
      stepIndex,
      label: step.label,
      repetition: step.repetition,
      recovery: step.recovery,
      startSeconds: step.startSeconds,
      durationSeconds: step.durationSeconds,
      elapsedSeconds:
        status === "upcoming"
          ? null
          : state.laps
              .filter(
                (lap) => lap.kind !== "cooldown" && lap.stepIndex === stepIndex,
              )
              .reduce((sum, lap) => sum + lap.sampleCount, 0),
      targetFromWatts: Math.round(toWatts(from) * factor),
      targetToWatts: Math.round(toWatts(to) * factor),
      targetFromPercent: round1(toPercent(from) * factor),
      targetToPercent: round1(toPercent(to) * factor),
      status,
      skipped: state.laps.some(
        (lap) => lap.stepIndex === stepIndex && lap.skipped,
      ),
      ...heartRateLapStats(state, stepIndex, samples),
      averagePower: mean(samples.map((s) => s.power)),
      averageHeartRate: mean(
        samples.flatMap((s) => (s.heartRate === null ? [] : [s.heartRate])),
      ),
    };
  });
}

export function lapPosition(
  rows: readonly Pick<LapTableRow, "recovery" | "stepIndex">[],
  current: Pick<LapTableRow, "recovery" | "stepIndex"> | null | undefined,
): string {
  const counted = rows.filter((row) => !row.recovery);
  const at = current
    ? rows.slice(0, current.stepIndex + 1).filter((row) => !row.recovery).length
    : counted.length;
  return `${Math.max(at, 1)} of ${counted.length}`;
}
