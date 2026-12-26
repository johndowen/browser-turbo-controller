import { zoneOf } from "./zones.js";

export interface DurabilitySample {
  readonly ts: number;
  readonly power: number | null;
  readonly heartRate: number | null;
}

export interface ThresholdFigure {
  readonly reps: number;
  readonly minutes: number;
  readonly watts: number;
  readonly rise: number;
}

export interface Durability {
  readonly ftp: number | null;
  readonly decoupling: number | null;
  readonly threshold: ThresholdFigure | null;
}

interface Run {
  readonly power: (number | null)[];
  readonly heartRate: (number | null)[];
}

const MAX_STEP_MS = 1500;
const MIN_STEADY_SECONDS = 20 * 60;
const SKIP_SECONDS = 10 * 60;
const MIN_REP_SECONDS = 180;
const LAST_SECONDS = 120;
const STEADY_SPREAD = 0.1;
const REP_SPREAD = 0.05;
const BRIDGE_SECONDS = 60;

const mean = (all: readonly (number | null)[]): number => {
  const v = all.filter((x): x is number => x !== null);
  return v.reduce((a, b) => a + b, 0) / (v.length || 1);
};

const runsInZones = (
  samples: readonly DurabilitySample[],
  ftp: number,
  zones: readonly number[],
): Run[] => {
  const out: Run[] = [];
  let current: Run | null = null;
  let pending: DurabilitySample[] = [];
  let previous = Number.NEGATIVE_INFINITY;
  for (const s of samples) {
    if (s.ts - previous > MAX_STEP_MS) {
      current = null;
      pending = [];
    }
    previous = s.ts;
    const inZone =
      s.power !== null &&
      s.heartRate !== null &&
      s.power > 0 &&
      zones.includes(zoneOf((s.power / ftp) * 100));
    if (!inZone) {
      if (current) {
        pending.push(s);
        if (pending.length >= BRIDGE_SECONDS) {
          current = null;
          pending = [];
        }
      }
      continue;
    }
    if (!current) {
      current = { power: [], heartRate: [] };
      out.push(current);
    }
    for (const d of [...pending, s]) {
      current.power.push(d.power);
      current.heartRate.push(d.heartRate);
    }
    pending = [];
  }
  return out.filter((r) => zones.includes(zoneOf((mean(r.power) / ftp) * 100)));
};

const steadyPart = (run: Run): number | null => {
  if (run.power.length < MIN_STEADY_SECONDS) return null;
  const overall = mean(run.power);
  for (let m = 0; (m + 1) * 60 <= run.power.length; m++)
    if (
      Math.abs(mean(run.power.slice(m * 60, (m + 1) * 60)) - overall) >
      overall * STEADY_SPREAD
    )
      return null;
  const power = run.power.slice(SKIP_SECONDS);
  const heartRate = run.heartRate.slice(SKIP_SECONDS);
  const half = Math.floor(power.length / 2);
  const ratio = (from: number, to: number) =>
    mean(power.slice(from, to)) / mean(heartRate.slice(from, to));
  const first = ratio(0, half);
  const second = ratio(half, power.length);
  const value = Math.round(((first - second) / first) * 1000) / 10;
  return value === 0 ? 0 : value;
};

const steadyDecoupling = (run: Run): number | null => {
  const minutes: number[] = [];
  for (let m = 0; (m + 1) * 60 <= run.power.length; m++)
    minutes.push(mean(run.power.slice(m * 60, (m + 1) * 60)));
  if (minutes.length === 0) return null;
  const body = [...minutes].sort((a, b) => a - b)[minutes.length >> 1] ?? 0;
  const off = (m: number) =>
    Math.abs((minutes[m] ?? 0) - body) > body * STEADY_SPREAD;
  let head = 0;
  while (head < minutes.length && off(head)) head++;
  let tail = minutes.length;
  while (tail > head && off(tail - 1)) tail--;
  const end = tail === minutes.length ? run.power.length : tail * 60;
  return steadyPart({
    power: run.power.slice(head * 60, end),
    heartRate: run.heartRate.slice(head * 60, end),
  });
};

const thresholdFigure = (
  samples: readonly DurabilitySample[],
  ftp: number,
): ThresholdFigure | null => {
  const reps = runsInZones(samples, ftp, [3]).filter(
    (r) => r.power.length >= MIN_REP_SECONDS,
  );
  let best: Run[] = [];
  for (const anchor of reps) {
    const base = mean(anchor.power);
    const group = reps.filter(
      (r) => Math.abs(mean(r.power) - base) <= base * REP_SPREAD,
    );
    if (group.length > best.length) best = group;
  }
  const first = best[0];
  const last = best[best.length - 1];
  if (best.length < 2 || !first || !last) return null;
  const tail = (r: Run) => mean(r.heartRate.slice(-LAST_SECONDS));
  return {
    reps: best.length,
    minutes: Math.round(mean(best.map((r) => r.power.length)) / 60),
    watts: Math.round(mean(best.flatMap((r) => r.power))),
    rise: Math.round(tail(last) - tail(first)),
  };
};

export function durabilityOf(
  samples: readonly DurabilitySample[],
  ftp: number | null | undefined,
): Durability {
  if (ftp == null || ftp <= 0)
    return { ftp: null, decoupling: null, threshold: null };
  const figures = runsInZones(samples, ftp, [1, 2])
    .sort((a, b) => b.power.length - a.power.length)
    .map(steadyDecoupling)
    .filter((v): v is number => v !== null);
  return {
    ftp,
    decoupling: figures[0] ?? null,
    threshold: thresholdFigure(samples, ftp),
  };
}
