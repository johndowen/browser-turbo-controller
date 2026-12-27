import type { Analysis, LapRow } from "./analysis.js";
import type { Durability } from "./durability.js";
import type { FitnessDay } from "./fitness.js";
import { BEST_DURATIONS, type NewBest, rideBests } from "./powerBests.js";
import type { Weakness } from "./powerProfile.js";
import { heartRateZoneSeconds } from "./workout.js";

export interface RideFactsInput {
  readonly analysis: Analysis;
  readonly durability: Durability | null;
  readonly newBests: readonly NewBest[];
  readonly day: FitnessDay | null;
  readonly weakness: Weakness | null;
  readonly thresholdHeartRate?: number | null;
}

export interface RideFactsStep {
  readonly step: number;
  readonly skipped: boolean;
  readonly seconds: number;
  readonly targetWatts: number | null;
  readonly averageWatts: number | null;
  readonly heldPercent: number | null;
  readonly targetHeartRate: number | null;
  readonly averageHeartRate: number | null;
  readonly secondsOnHeartRateTarget: number | null;
}

export interface RideFacts {
  readonly durationSeconds: number | null;
  readonly load: number | null;
  readonly plannedLoad: number | null;
  readonly steps: readonly RideFactsStep[];
  readonly heartRateDriftPercent: number | null;
  readonly newBests: readonly { label: string; watts: number }[];
  readonly fitness: number | null;
  readonly fatigue: number | null;
  readonly form: number | null;
  readonly weakness: { seconds: number; zone: string } | null;
  readonly powerZoneSeconds: readonly number[] | null;
  readonly heartRateZoneSeconds: readonly number[] | null;
  readonly rideBests: readonly { label: string; watts: number }[];
}

const rounded = (value: number | null | undefined) =>
  value === null || value === undefined ? null : Math.round(value);

function weightedMean(
  laps: readonly LapRow[],
  pick: (lap: LapRow) => number | null,
): number | null {
  let total = 0;
  let weight = 0;
  for (const lap of laps) {
    const value = pick(lap);
    if (value === null) continue;
    total += value * lap.sampleCount;
    weight += lap.sampleCount;
  }
  return weight === 0 ? null : total / weight;
}

function stepFacts(stepIndex: number, laps: readonly LapRow[]): RideFactsStep {
  const average = weightedMean(laps, (lap) => lap.averagePower);
  const target = weightedMean(laps, (lap) => lap.averageTarget);
  const heartRate = weightedMean(laps, (lap) => lap.averageHeartRate);
  const onTarget = laps.flatMap((lap) =>
    lap.secondsOnTarget === null ? [] : [lap.secondsOnTarget],
  );
  return {
    step: stepIndex + 1,
    skipped: laps.some((lap) => lap.kind === "step" && lap.skipped),
    seconds: laps.reduce((sum, lap) => sum + lap.sampleCount, 0),
    targetWatts: rounded(target),
    averageWatts: rounded(average),
    heldPercent:
      average === null || target === null || target === 0
        ? null
        : Math.round((average / target) * 100),
    targetHeartRate: laps[0]?.heartRateTarget?.plannedBpm ?? null,
    averageHeartRate: rounded(heartRate),
    secondsOnHeartRateTarget:
      onTarget.length === 0 ? null : onTarget.reduce((a, b) => a + b, 0),
  };
}

export function rideFacts(input: RideFactsInput): RideFacts {
  const { analysis, durability, newBests, day, weakness } = input;
  const thresholdHeartRate = input.thresholdHeartRate ?? null;
  const { chart } = analysis;
  const samples = chart.power.flatMap((power, i) =>
    power === null ? [] : [{ ts: (chart.time[i] ?? 0) * 1000, power }],
  );
  const watts = rideBests(samples);
  const bests = BEST_DURATIONS.flatMap(({ label }, i) => {
    const w = watts[i];
    return w === null || w === undefined
      ? []
      : [{ label, watts: Math.round(w) }];
  });
  const byStep = new Map<number, LapRow[]>();
  for (const lap of analysis.laps) {
    if (lap.kind === "cooldown" || lap.stepIndex === null) continue;
    byStep.set(lap.stepIndex, [...(byStep.get(lap.stepIndex) ?? []), lap]);
  }
  const steps = [...byStep.keys()]
    .sort((a, b) => a - b)
    .map((index) => stepFacts(index, byStep.get(index) ?? []));
  return {
    durationSeconds: rounded(analysis.ridden?.durationSeconds),
    load: rounded(analysis.ridden?.load),
    plannedLoad: rounded(analysis.planned?.load),
    steps,
    heartRateDriftPercent: durability?.decoupling ?? null,
    newBests: newBests.map((best) => ({
      label: best.label,
      watts: Math.round(best.watts),
    })),
    fitness: rounded(day?.fitness),
    fatigue: rounded(day?.fatigue),
    form: rounded(day?.form),
    weakness: weakness
      ? { seconds: weakness.seconds, zone: weakness.zoneId }
      : null,
    powerZoneSeconds: analysis.ridden?.zoneSeconds ?? null,
    heartRateZoneSeconds: heartRateZoneSeconds(
      chart.heartRate,
      thresholdHeartRate,
    ),
    rideBests: bests,
  };
}
