import type { RideSample, RideState } from "./ride.js";

const ON_TARGET_BPM = 2;

export interface HeartRateLapTarget {
  readonly fromBpm: number;
  readonly toBpm: number;
}

export interface HeartRateLapStats {
  readonly heartRateTarget: HeartRateLapTarget | null;
  readonly secondsOnTarget: number | null;
}

const lowest = (values: readonly number[]) =>
  values.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
const highest = (values: readonly number[]) =>
  values.reduce((a, b) => Math.max(a, b), Number.NEGATIVE_INFINITY);

function targetRange(
  targets: readonly number[],
  planned: number | null,
): HeartRateLapTarget | null {
  if (targets.length > 0)
    return { fromBpm: lowest(targets), toBpm: highest(targets) };
  if (planned === null) return null;
  return { fromBpm: planned, toBpm: planned };
}

export function heartRateLapStats(
  state: RideState,
  stepIndex: number | null,
  samples: readonly RideSample[],
): HeartRateLapStats {
  const step = stepIndex === null ? undefined : state.plan.steps[stepIndex];
  if (!step?.heartRate) return { heartRateTarget: null, secondsOnTarget: null };
  const targets = samples.flatMap((s) =>
    s.targetHeartRate === null ? [] : [s.targetHeartRate],
  );
  const range = targetRange(targets, step.heartRate.targetBpm);
  const secondsOnTarget = samples.filter(
    (s) =>
      s.targetHeartRate !== null &&
      s.heartRate !== null &&
      Math.abs(s.heartRate - s.targetHeartRate) <= ON_TARGET_BPM,
  ).length;
  return { heartRateTarget: range, secondsOnTarget };
}

export function combineHeartRateLapStats(
  laps: readonly HeartRateLapStats[],
): HeartRateLapStats {
  const targets = laps.flatMap((l) =>
    l.heartRateTarget === null ? [] : [l.heartRateTarget],
  );
  const timed = laps.flatMap((l) =>
    l.secondsOnTarget === null ? [] : [l.secondsOnTarget],
  );
  return {
    heartRateTarget:
      targets.length === 0
        ? null
        : {
            fromBpm: lowest(targets.map((t) => t.fromBpm)),
            toBpm: highest(targets.map((t) => t.toBpm)),
          },
    secondsOnTarget:
      timed.length === 0 ? null : timed.reduce((a, b) => a + b, 0),
  };
}
