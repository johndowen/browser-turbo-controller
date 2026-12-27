import type { Analysis, LapRow } from "./analysis.js";
import type { Durability } from "./durability.js";
import type { FitnessDay } from "./fitness.js";
import type {
  EnduranceBase,
  FourWeeksCompared,
  FourWeekTotals,
} from "./fourWeeks.js";
import { BEST_DURATIONS, type NewBest, rideBests } from "./powerBests.js";
import type { Weakness } from "./powerProfile.js";
import { heartRateZoneSeconds } from "./workout.js";
import { ZONES, zoneOf } from "./zones.js";

export interface RideFactsInput {
  readonly analysis: Analysis;
  readonly durability: Durability | null;
  readonly newBests: readonly NewBest[];
  readonly day: FitnessDay | null;
  readonly weakness: Weakness | null;
  readonly thresholdHeartRate?: number | null;
  readonly fourWeeks?: FourWeeksCompared | null | undefined;
}

export interface RideFactsStep {
  readonly step: number;
  readonly skipped: boolean;
  readonly seconds?: number | undefined;
  readonly targetWatts?: number | undefined;
  readonly averageWatts?: number | undefined;
  readonly heldPercent?: number | undefined;
  readonly targetHeartRate?: number | undefined;
  readonly averageHeartRate?: number | undefined;
  readonly secondsOnHeartRateTarget?: number | undefined;
}

export interface RideFactsZone {
  readonly zone: string;
  readonly name: string;
  readonly seconds: number;
  readonly percent: number;
}

export type RideType =
  | "easy riding with repeated hard efforts"
  | "hard efforts"
  | "threshold"
  | "tempo"
  | "endurance"
  | "recovery"
  | "mixed";

export const FITNESS_AREAS = [
  "recovery",
  "aerobic endurance",
  "muscular endurance",
  "threshold power",
  "VO2max",
  "anaerobic capacity",
  "sprint power",
] as const;

export interface RideFacts {
  readonly rideTimeSeconds?: number | undefined;
  readonly averagePowerWatts?: number | undefined;
  readonly averageHeartRateBpm?: number | undefined;
  readonly averageCadenceRpm?: number | undefined;
  readonly heartRateDriftPercent?: number | undefined;
  readonly load?: number | undefined;
  readonly plannedLoad?: number | undefined;
  readonly powerZones?: readonly RideFactsZone[] | undefined;
  readonly heartRateZones?: readonly RideFactsZone[] | undefined;
  readonly bests?:
    | readonly {
        duration: string;
        watts: number;
        newBest: boolean;
        cadenceRpm?: number;
      }[]
    | undefined;
  readonly rideType?: RideType | undefined;
  readonly built?: readonly string[] | undefined;
  readonly zone2Watts?: { from: number; to: number } | undefined;
  readonly steps?: readonly RideFactsStep[] | undefined;
  readonly fitness?: number | undefined;
  readonly fatigue?: number | undefined;
  readonly form?: number | undefined;
  readonly weakness?: { seconds: number; zone: string } | undefined;
  readonly lastFourWeeks?: FourWeekTotals | undefined;
  readonly fourWeeksBefore?: FourWeekTotals | undefined;
  readonly enduranceBase?: EnduranceBase | undefined;
}

const finite = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const rounded = (value: number | null | undefined) =>
  finite(value) ? Math.round(value) : undefined;

function present<T extends object>(o: T): T {
  const copy = { ...o };
  for (const k in copy) {
    if (copy[k] === undefined || copy[k] === null) delete copy[k];
  }
  return copy;
}

function zoneFacts(
  seconds: readonly number[],
  zoneCount: number,
): readonly RideFactsZone[] | undefined {
  const total = seconds.reduce((a, b) => a + b, 0);
  if (total <= 0) return undefined;
  return ZONES.slice(0, zoneCount).map((zone, i) => ({
    zone: zone.id,
    name: zone.name,
    seconds: seconds[i] ?? 0,
    percent: Math.round(((seconds[i] ?? 0) / total) * 100),
  }));
}

function typeOf(share: readonly number[]): RideType {
  const sum = (from: number, to: number) =>
    share.slice(from, to).reduce((a, b) => a + b, 0);
  const hard = sum(4, 7);
  if (hard >= 0.1 && sum(0, 2) >= 0.5)
    return "easy riding with repeated hard efforts";
  if (hard >= 0.1) return "hard efforts";
  if ((share[3] ?? 0) >= 0.2) return "threshold";
  if ((share[2] ?? 0) >= 0.25) return "tempo";
  if ((share[1] ?? 0) >= 0.5) return "endurance";
  if ((share[0] ?? 0) >= 0.6) return "recovery";
  return "mixed";
}

function typeAndBuilt(
  analysis: Analysis,
  heartRateSeconds: readonly number[] | null,
): { rideType: RideType; built: string[] } | null {
  const ftp = analysis.ftp;
  let share: number[] | null = null;
  if (finite(ftp) && ftp > 0) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    let pedalling = 0;
    for (const power of analysis.chart.power) {
      if (power === null || !(power > 0)) continue;
      const i = zoneOf((power / ftp) * 100);
      counts[i] = (counts[i] ?? 0) + 1;
      pedalling += 1;
    }
    if (pedalling > 0) share = counts.map((c) => c / pedalling);
  }
  if (share === null && heartRateSeconds) {
    const total = heartRateSeconds.reduce((a, b) => a + b, 0);
    if (total > 0) share = [...heartRateSeconds.map((s) => s / total), 0, 0];
  }
  if (share === null) return null;
  return {
    rideType: typeOf(share),
    built: FITNESS_AREAS.filter((_, i) => (share[i] ?? 0) >= 0.1),
  };
}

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
  return present({
    step: stepIndex + 1,
    skipped: laps.some((lap) => lap.kind === "step" && lap.skipped),
    seconds: laps.reduce((sum, lap) => sum + lap.sampleCount, 0),
    targetWatts: rounded(target),
    averageWatts: rounded(average),
    heldPercent:
      average === null || target === null || target === 0
        ? undefined
        : Math.round((average / target) * 100),
    targetHeartRate: laps[0]?.heartRateTarget?.plannedBpm,
    averageHeartRate: rounded(heartRate),
    secondsOnHeartRateTarget:
      onTarget.length === 0 ? undefined : onTarget.reduce((a, b) => a + b, 0),
  });
}

const meanCadence = (values: readonly (number | null | undefined)[]) => {
  const on = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
  );
  return on.length === 0
    ? undefined
    : Math.round(on.reduce((a, b) => a + b, 0) / on.length);
};

function bestWindowCadence(
  chart: Analysis["chart"],
  seconds: number,
): number | undefined {
  const cadence = chart.cadence;
  if (!cadence) return undefined;
  let best: number | null = null;
  let bestFrom = -1;
  let start = 0;
  let sum = 0;
  let previous = Number.NEGATIVE_INFINITY;
  const idx: number[] = [];
  chart.power.forEach((power, i) => {
    if (power === null) return;
    const ts = (chart.time[i] ?? 0) * 1000;
    const k = idx.length;
    idx.push(i);
    if (ts - previous > 1500) {
      start = k;
      sum = 0;
    }
    previous = ts;
    sum += power;
    if (k - start >= seconds) sum -= chart.power[idx[start++] ?? 0] ?? 0;
    if (k - start + 1 === seconds && (best === null || sum / seconds > best)) {
      best = sum / seconds;
      bestFrom = start;
    }
  });
  if (bestFrom < 0) return undefined;
  return meanCadence(
    idx.slice(bestFrom, bestFrom + seconds).map((i) => cadence[i]),
  );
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
  const ridden = analysis.ridden;
  const hrSeconds = heartRateZoneSeconds(chart.heartRate, thresholdHeartRate);
  const typed = typeAndBuilt(analysis, hrSeconds);
  const ftp = analysis.ftp;
  const bestFacts = bests.map((b) => {
    const cadenceRpm = bestWindowCadence(
      chart,
      BEST_DURATIONS.find((d) => d.label === b.label)?.seconds ?? 0,
    );
    return {
      duration: b.label,
      watts: b.watts,
      newBest: newBests.some((n) => n.label === b.label),
      ...(cadenceRpm === undefined ? {} : { cadenceRpm }),
    };
  });
  return present({
    rideTimeSeconds: rounded(
      ridden?.durationSeconds ?? analysis.elapsedSeconds,
    ),
    averagePowerWatts: rounded(ridden?.averagePower),
    averageHeartRateBpm: rounded(analysis.averageHeartRate),
    averageCadenceRpm: meanCadence(chart.cadence ?? []),
    heartRateDriftPercent: finite(durability?.decoupling)
      ? durability.decoupling
      : undefined,
    load: rounded(ridden?.load),
    plannedLoad: rounded(analysis.planned?.load),
    powerZones:
      Array.isArray(ridden?.zoneSeconds) &&
      chart.power.some((power) => power !== null)
        ? zoneFacts(ridden.zoneSeconds, 7)
        : undefined,
    heartRateZones: hrSeconds ? zoneFacts(hrSeconds, 5) : undefined,
    bests: bestFacts.length > 0 ? bestFacts : undefined,
    rideType: typed?.rideType,
    built: typed && typed.built.length > 0 ? typed.built : undefined,
    zone2Watts:
      finite(ftp) && ftp > 0
        ? { from: Math.round(ftp * 0.56), to: Math.round(ftp * 0.75) }
        : undefined,
    steps: steps.length > 0 ? steps : undefined,
    fitness: rounded(day?.fitness),
    fatigue: rounded(day?.fatigue),
    form: rounded(day?.form),
    weakness: weakness
      ? { seconds: weakness.seconds, zone: weakness.zoneId }
      : undefined,
    lastFourWeeks: input.fourWeeks?.last,
    fourWeeksBefore: input.fourWeeks?.before,
    enduranceBase: input.fourWeeks?.enduranceBase,
  });
}
