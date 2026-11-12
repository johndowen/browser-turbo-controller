// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * Analysis: the post-Ride review of a finished Ride File. Everything is derived
 * from the Ride File by folding it, and the headline numbers come from the same
 * calculation module as the Workout editor preview, applied to the recorded
 * samples, so planned and ridden figures compare directly.
 *
 * Pauses and crash gaps record no samples, so they never enter an average; they
 * are reported as gaps and break the chart's lines.
 */
import { calculate, type PowerStats } from "./calc.js";
import {
  analyseOutdoorRide,
  isOutdoorRideId,
  type LoadSource,
  loadSourceOf,
  outdoorName,
  readOutdoorRide,
  startsSameRide,
} from "./outdoorStore.js";
import {
  foldRideFile,
  type Gap,
  type PauseReason,
  type RideState,
} from "./ride.js";
import type { RideFileStore } from "./ridefile.js";
import { zoneOf } from "./zones.js";

export interface LapRow {
  readonly kind: "step" | "manual" | "cooldown";
  readonly stepIndex: number | null;
  readonly label: string;
  readonly skipped: boolean;
  readonly startSecond: number;
  readonly sampleCount: number;
  readonly averagePower: number | null;
  /** Average over the seconds the heart-rate strap was read, or null if none. */
  readonly averageHeartRate: number | null;
  readonly averageTarget: number | null;
  /** Average power as a percent of average target: how closely the target was hit. */
  readonly targetAccuracy: number | null;
}

/** Laps shown together: one repeat block ("10 x 20s/40s") or a single Lap. */
export interface LapGroup {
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
  /** Timestamp the gap starts at, and seconds from the Ride's start. */
  readonly from: number;
  readonly startSecond: number;
  /** Length of the gap; for a crash gap it runs until the Rider Resumed. */
  readonly seconds: number;
}

/** Aligned arrays for the time-series chart; null breaks the line at a gap. */
export interface ChartSeries {
  /** Seconds since the Ride started (wall time, so gaps keep their width). */
  readonly time: readonly number[];
  readonly power: readonly (number | null)[];
  readonly heartRate: readonly (number | null)[];
  readonly target: readonly (number | null)[];
}

export interface Analysis {
  readonly name: string;
  readonly ftp: number;
  readonly startedAt: number;
  /** Wall-clock seconds from start to the last line, gaps included. */
  readonly elapsedSeconds: number;
  /** Numbers for the recorded samples; null if nothing was recorded. */
  readonly ridden: PowerStats | null;
  /** The same numbers for the Workout as planned (before any Intensity Adjustment). */
  readonly planned: PowerStats | null;
  /** Ridden Load minus planned Load, or null if either is missing. */
  readonly loadDifference: number | null;
  /** Average over the seconds the heart-rate strap was read, or null if none. */
  readonly averageHeartRate: number | null;
  /** Distance ridden in metres, or null in a Ride File from before Virtual Speed. */
  readonly distanceMeters: number | null;
  readonly laps: readonly LapRow[];
  readonly groups: readonly LapGroup[];
  readonly gaps: readonly GapRow[];
  readonly chart: ChartSeries;
  /** Set for an Outdoor Ride: its Load and where it came from (null for an Indoor Ride). */
  readonly outdoorLoad: {
    readonly source: LoadSource;
    readonly load: number;
    /** True for an indoor activity synced from intervals.icu. */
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
    };
  });
}

/** Sample-weighted mean of a per-Lap average. */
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
    // Heart-rate averages are weighted by the seconds with a reading, which Laps do not carry; approximate by sample count.
    averageHeartRate: weighted(
      laps,
      (l) => l.averageHeartRate,
      (l) => l.sampleCount,
    ),
    averageTarget,
    targetAccuracy: accuracy(averagePower, averageTarget),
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

/**
 * Groups the step Laps of a repeat block, e.g. "10 x 20s/40s". A new block
 * starts when the pass index falls back; manual Laps and Steps outside a repeat
 * stand alone.
 */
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
  let previous: number | null = null;
  for (const s of state.samples) {
    // More than a missed tick apart means a gap: a null point breaks the line.
    if (previous !== null && s.ts - previous > 1500) {
      time.push((previous + 1000 - startedAt) / 1000);
      power.push(null);
      heartRate.push(null);
      target.push(null);
    }
    time.push((s.ts - startedAt) / 1000);
    power.push(s.power);
    heartRate.push(s.heartRate);
    target.push(s.target);
    previous = s.ts;
  }
  return { time, power, heartRate, target };
}

/** Analyses a Ride File's lines. Throws if the file is unreadable or the Ride did not finish. */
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
  /** Load of the Workout as planned, to compare with rides of the same Workout. */
  readonly plannedLoad: number | null;
  /** True for an Outdoor Ride (the card carries an outdoor label). */
  readonly outdoor: boolean;
  /** Where the Load came from. An Indoor Ride's Load is calculated from its power. */
  readonly loadSource: LoadSource;
  readonly averagePower: number | null;
  readonly averageHeartRate: number | null;
  /** Metres, or null when the Ride File has no distance. */
  readonly distanceMeters: number | null;
  /** Power over the Ride in equal time slices, each with its Zone index, for a small graph. */
  readonly powerGraph: readonly PowerSlice[];
}

export interface PowerSlice {
  readonly percentOfFtp: number;
  /** Zone index, 0 = Z1 ... 6 = Z7. */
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

/** Finished Rides, newest first. Unfinished and unreadable Ride Files are skipped, not deleted. */
export async function listRides(store: RideFileStore): Promise<RideSummary[]> {
  const rides: RideSummary[] = [];
  for (const id of await store.ids()) {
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
        powerGraph: powerGraph(
          a.chart.power.flatMap((p) => (p === null ? [] : [p])),
          a.ftp,
        ),
      });
    } catch {
      // An unreadable Ride File is left out of the list, not deleted.
    }
  }
  // A synced copy of a session the app recorded itself is hidden: one ride, the app's.
  const own = rides.filter((r) => !isOutdoorRideId(r.id));
  return rides
    .filter(
      (r) =>
        !isOutdoorRideId(r.id) ||
        !own.some((o) => startsSameRide(o.startedAt, r.startedAt)),
    )
    .sort((x, y) => y.startedAt - x.startedAt);
}
