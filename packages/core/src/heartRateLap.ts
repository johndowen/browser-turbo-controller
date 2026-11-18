import type { RideSample, RideState } from "./ride.js";

const ON_TARGET_BPM = 2;

export interface HeartRateLapTarget {
  readonly plannedBpm: number;
  readonly finalBpm: number;
}

export interface HeartRateLapStats {
  readonly heartRateTarget: HeartRateLapTarget | null;
  readonly secondsOnTarget: number | null;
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
  const plannedBpm = step.heartRate.targetBpm ?? targets[0] ?? null;
  const finalBpm = targets[targets.length - 1] ?? plannedBpm;
  const secondsOnTarget = samples.filter(
    (s) =>
      s.targetHeartRate !== null &&
      s.heartRate !== null &&
      Math.abs(s.heartRate - s.targetHeartRate) <= ON_TARGET_BPM,
  ).length;
  const heartRateTarget =
    plannedBpm === null || finalBpm === null ? null : { plannedBpm, finalBpm };
  return { heartRateTarget, secondsOnTarget };
}

export function combineHeartRateLapStats(
  laps: readonly HeartRateLapStats[],
): HeartRateLapStats {
  const targets = laps.flatMap((l) =>
    l.heartRateTarget === null ? [] : [l.heartRateTarget],
  );
  const first = targets[0];
  const last = targets[targets.length - 1];
  const timed = laps.flatMap((l) =>
    l.secondsOnTarget === null ? [] : [l.secondsOnTarget],
  );
  return {
    heartRateTarget:
      first && last
        ? { plannedBpm: first.plannedBpm, finalBpm: last.finalBpm }
        : null,
    secondsOnTarget:
      timed.length === 0 ? null : timed.reduce((a, b) => a + b, 0),
  };
}
