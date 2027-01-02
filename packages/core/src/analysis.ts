// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { calculate, type PowerStats } from "./calc.js";
import {
  combineHeartRateLapStats,
  type HeartRateLapStats,
  heartRateLapStats,
} from "./heartRateLap.js";
import {
  analyseOutdoorRide,
  isOutdoorRideId,
  type LoadSource,
  loadSourceOf,
  outdoorName,
  readOutdoorRide,
} from "./outdoorStore.js";
import {
  foldRideFile,
  type Gap,
  type PauseReason,
  type RideState,
} from "./ride.js";
import type { RideBlock } from "./rideBlocks.js";
import type { RideFileStore } from "./ridefile.js";
import { isSameRide, startsSameRide } from "./rideMatch.js";
import type { RouteShapePoint } from "./routeColouring.js";
import { zoneOf } from "./zones.js";

export interface LapRow extends HeartRateLapStats {
  readonly kind: "step" | "manual" | "cooldown";
  readonly stepIndex: number | null;
  readonly label: string;
  readonly skipped: boolean;
  readonly startSecond: number;
  readonly sampleCount: number;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
  readonly averageTarget: number | null;
  readonly targetAccuracy: number | null;
}

export interface LapGroup extends HeartRateLapStats {
  readonly label: string;
  readonly laps: readonly LapRow[];
  readonly sampleCount: number;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
  readonly averageTarget: number | null;
  readonly targetAccuracy: number | null;
}

export interface GapRow {
  readonly reason: PauseReason;
  readonly from: number;
  readonly startSecond: number;
  readonly seconds: number;
}

export interface ChartSeries {
  readonly time: readonly number[];
  readonly power: readonly (number | null)[];
  readonly heartRate: readonly (number | null)[];
  readonly target: readonly (number | null)[];
  readonly cadence?: readonly (number | null)[];
}

export interface Analysis {
  readonly name: string;
  readonly ftp: number;
  readonly startedAt: number;
  readonly elapsedSeconds: number;
  readonly ridden: PowerStats | null;
  readonly planned: PowerStats | null;
  readonly loadDifference: number | null;
  readonly averageHeartRate: number | null;
  readonly distanceMeters: number | null;
  readonly laps: readonly LapRow[];
  readonly groups: readonly LapGroup[];
  readonly gaps: readonly GapRow[];
  readonly chart: ChartSeries;
  readonly outdoorLoad: {
    readonly source: LoadSource;
    readonly load: number;
    readonly indoor?: boolean;
  } | null;
}

const mean = (values: readonly number[]) =>
  values.length === 0
    ? null
    : values.reduce((a, b) => a + b, 0) / values.length;

function accuracy(power: number | null, target: number | null): number | null {
  return power === null || target === null || target === 0
    ? null
    : (power / target) * 100;
}

function stepLabel(
  label: string | undefined,
  stepIndex: number | null,
): string {
  if (label?.trim()) return label;
  return stepIndex === null ? "Cool-down" : `Step ${stepIndex + 1}`;
}

function lapRows(state: RideState): LapRow[] {
  return state.laps.map((lap) => {
    const samples = state.samples.slice(
      lap.firstSample,
      lap.firstSample + lap.sampleCount,
    );
    const step =
      lap.stepIndex === null ? undefined : state.plan.steps[lap.stepIndex];
    const averagePower = mean(samples.map((s) => s.power));
    const averageTarget = mean(samples.map((s) => s.target));
    const base = stepLabel(step?.label, lap.stepIndex);
    return {
      kind: lap.kind,
      stepIndex: lap.stepIndex,
      label: lap.kind === "manual" ? `Lap (${base})` : base,
      skipped: lap.skipped,
      startSecond: lap.startSecond,
      sampleCount: samples.length,
      averagePower,
      averageHeartRate: mean(
        samples.flatMap((s) => (s.heartRate === null ? [] : [s.heartRate])),
      ),
      averageTarget,
      targetAccuracy: accuracy(averagePower, averageTarget),
      ...heartRateLapStats(
        state,
        lap.kind === "step" ? lap.stepIndex : null,
        samples,
      ),
    };
  });
}

function weighted(
  laps: readonly LapRow[],
  pick: (l: LapRow) => number | null,
  weight: (l: LapRow) => number,
): number | null {
  let sum = 0;
  let total = 0;
  for (const lap of laps) {
    const v = pick(lap);
    if (v === null) continue;
    sum += v * weight(lap);
    total += weight(lap);
  }
  return total === 0 ? null : sum / total;
}

function makeGroup(label: string, laps: readonly LapRow[]): LapGroup {
  const averagePower = weighted(
    laps,
    (l) => l.averagePower,
    (l) => l.sampleCount,
  );
  const averageTarget = weighted(
    laps,
    (l) => l.averageTarget,
    (l) => l.sampleCount,
  );
  return {
    label,
    laps,
    sampleCount: laps.reduce((n, l) => n + l.sampleCount, 0),
    averagePower,
    averageHeartRate: weighted(
      laps,
      (l) => l.averageHeartRate,
      (l) => l.sampleCount,
    ),
    averageTarget,
    targetAccuracy: accuracy(averagePower, averageTarget),
    ...combineHeartRateLapStats(laps),
  };
}

const shortDuration = (s: number) =>
  s % 3600 === 0
    ? `${s / 3600}h`
    : s % 60 === 0
      ? `${s / 60}m`
      : s < 60
        ? `${s}s`
        : `${Math.floor(s / 60)}m${s % 60}s`;

function groupLaps(state: RideState, laps: readonly LapRow[]): LapGroup[] {
  const groups: LapGroup[] = [];
  let run: LapRow[] = [];
  let lastIndex = -1;
  const flush = () => {
    if (run.length === 0) return;
    const first = state.plan.steps[run[0]!.stepIndex!]!;
    const pass: number[] = [];
    for (let i = run[0]!.stepIndex!; ; i++) {
      const s = state.plan.steps[i];
      if (
        !s?.repetition ||
        s.repetition.index !== first.repetition!.index ||
        s.repetition.count !== first.repetition!.count
      )
        break;
      pass.push(s.durationSeconds);
    }
    groups.push(
      makeGroup(
        `${first.repetition!.count} x ${pass.map(shortDuration).join("/")}`,
        run,
      ),
    );
    run = [];
  };
  for (const lap of laps) {
    const step =
      lap.kind === "step" && lap.stepIndex !== null
        ? state.plan.steps[lap.stepIndex]
        : undefined;
    if (!step?.repetition) {
      flush();
      groups.push(makeGroup(lap.label, [lap]));
      lastIndex = -1;
      continue;
    }
    if (step.repetition.index < lastIndex) flush();
    run.push(lap);
    lastIndex = step.repetition.index;
  }
  flush();
  return groups;
}

function gapRows(state: RideState, startedAt: number): GapRow[] {
  return state.pauses.map((g: Gap) => {
    const to = g.to ?? g.recoveredAt ?? state.lastTs;
    return {
      reason: g.reason,
      from: g.from,
      startSecond: (g.from - startedAt) / 1000,
      seconds: Math.max(0, (to - g.from) / 1000),
    };
  });
}

function chartOf(state: RideState, startedAt: number): ChartSeries {
  const time: number[] = [];
  const power: (number | null)[] = [];
  const heartRate: (number | null)[] = [];
  const target: (number | null)[] = [];
  const cadence: (number | null)[] = [];
  let previous: number | null = null;
  for (const s of state.samples) {
    if (previous !== null && s.ts - previous > 1500) {
      time.push((previous + 1000 - startedAt) / 1000);
      power.push(null);
      heartRate.push(null);
      target.push(null);
      cadence.push(null);
    }
    time.push((s.ts - startedAt) / 1000);
    power.push(s.power);
    heartRate.push(s.heartRate);
    target.push(s.target);
    cadence.push(s.cadence);
    previous = s.ts;
  }
  return { time, power, heartRate, target, cadence };
}

export function analyseRide(lines: readonly string[]): Analysis {
  const outdoor = readOutdoorRide(lines);
  if (outdoor) return analyseOutdoorRide(outdoor);
  const state = foldRideFile(lines);
  if (state.phase !== "finished")
    throw new Error("Only a finished Ride can be analysed");
  const startedAt = (
    JSON.parse(lines.find((l) => l.trim() !== "")!) as { ts: number }
  ).ts;
  const ridden = calculate(
    state.samples.map((s) => s.power),
    state.ftp,
  );
  const planned = state.plan.watts
    ? calculate(state.plan.watts, state.ftp)
    : null;
  const laps = lapRows(state);
  return {
    name: state.name,
    ftp: state.ftp,
    startedAt,
    elapsedSeconds: (state.lastTs - startedAt) / 1000,
    ridden,
    planned,
    loadDifference: ridden && planned ? ridden.load - planned.load : null,
    averageHeartRate: mean(
      state.samples.flatMap((s) => (s.heartRate === null ? [] : [s.heartRate])),
    ),
    distanceMeters: state.samples.at(-1)?.distance ?? null,
    laps,
    groups: groupLaps(state, laps),
    gaps: gapRows(state, startedAt),
    chart: chartOf(state, startedAt),
    outdoorLoad: null,
  };
}

export interface RideSummary {
  readonly id: string;
  readonly name: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly plannedLoad: number | null;
  readonly outdoor: boolean;
  readonly loadSource: LoadSource;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
  readonly distanceMeters: number | null;
  readonly climbMeters?: number;
  readonly powerGraph: readonly PowerSlice[];
  readonly laps?: readonly number[] | null;
  readonly possibleDuplicateOf?: readonly string[];
  readonly routeShape?: readonly RouteShapePoint[];
  readonly blocks?: readonly RideBlock[];
}

export interface PowerSlice {
  readonly percentOfFtp: number;
  readonly zone: number;
}

const GRAPH_SLICES = 48;

function powerGraph(powers: readonly number[], ftp: number): PowerSlice[] {
  const n = Math.min(GRAPH_SLICES, powers.length);
  const slices: PowerSlice[] = [];
  for (let i = 0; i < n; i++) {
    const part = powers.slice(
      Math.floor((i * powers.length) / n),
      Math.floor(((i + 1) * powers.length) / n),
    );
    const percentOfFtp =
      (part.reduce((a, b) => a + b, 0) / part.length / ftp) * 100;
    slices.push({ percentOfFtp, zone: zoneOf(percentOfFtp) });
  }
  return slices;
}

export async function listRides(store: RideFileStore): Promise<RideSummary[]> {
  const rides: RideSummary[] = [];
  for (const id of await store.ids()) {
    const held = store.summary ? await store.summary(id) : null;
    if (held) {
      rides.push({ ...held, id });
      continue;
    }
    try {
      const lines = await store.read(id);
      const outdoor = readOutdoorRide(lines);
      if (outdoor) {
        rides.push({
          id,
          name: outdoorName(outdoor),
          startedAt: outdoor.startedAt,
          durationSeconds: outdoor.summary.durationSeconds,
          load: outdoor.load.load,
          plannedLoad: null,
          outdoor: !outdoor.indoor,
          loadSource: loadSourceOf(outdoor),
          averagePower: outdoor.summary.averagePower,
          averageHeartRate: outdoor.summary.averageHeartRate,
          distanceMeters: outdoor.summary.distanceMeters,
          ...(typeof outdoor.summary.climbMeters === "number" && !outdoor.indoor
            ? { climbMeters: outdoor.summary.climbMeters }
            : {}),
          powerGraph: outdoor.load.ftp
            ? powerGraph(
                outdoor.samples.flatMap((s) =>
                  s.power === null ? [] : [s.power],
                ),
                outdoor.load.ftp,
              )
            : [],
        });
        continue;
      }
      const a = analyseRide(lines);
      rides.push({
        id,
        name: a.name,
        startedAt: a.startedAt,
        durationSeconds: a.ridden?.durationSeconds ?? 0,
        load: a.ridden?.load ?? null,
        plannedLoad: a.planned?.load ?? null,
        outdoor: false,
        loadSource: "power",
        averagePower: a.ridden?.averagePower ?? null,
        averageHeartRate: a.averageHeartRate,
        distanceMeters: a.distanceMeters,
        laps: a.laps.map((l) => l.sampleCount),
        powerGraph: powerGraph(
          a.chart.power.flatMap((p) => (p === null ? [] : [p])),
          a.ftp,
        ),
      });
    } catch {}
  }
  const own = rides.filter((r) => !isOutdoorRideId(r.id));
  const shown = rides.filter(
    (r) =>
      !isOutdoorRideId(r.id) ||
      !own.some((o) => startsSameRide(o.startedAt, r.startedAt)),
  );
  return shown
    .map((r) => {
      const twins = shown.filter(
        (o) =>
          o.id !== r.id &&
          !startsSameRide(o.startedAt, r.startedAt) &&
          isSameRide(o, r),
      );
      return twins.length
        ? { ...r, possibleDuplicateOf: twins.map((t) => t.id) }
        : r;
    })
    .sort((x, y) => y.startedAt - x.startedAt);
}
