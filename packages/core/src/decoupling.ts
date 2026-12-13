import { FITNESS_DAYS } from "./fitness.js";
import { isOutdoorRideId, readOutdoorRide } from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";
import type { RideFileStore } from "./ridefile.js";

export type DecouplingBand = "Z4" | "Z5" | "Z6";

export const DECOUPLING_BANDS: readonly DecouplingBand[] = ["Z4", "Z5", "Z6"];
const BAND_EDGES: readonly (readonly [DecouplingBand, number, number])[] = [
  ["Z4", 91, 110],
  ["Z5", 110, 125],
  ["Z6", 125, 151],
];

const MIN_EFFORT_SECONDS = 180;
const BASELINE_MINUTE = 1;
const DRIFT = 1.05;
const MAX_STEP_MS = 1500;
const MIN_EFFORTS = 3;

export interface EffortSample {
  readonly ts: number;
  readonly power: number | null;
  readonly heartRate: number | null;
}

export interface Effort {
  readonly band: DecouplingBand;
  readonly seconds: number;
  readonly decoupledAt: number | null;
  readonly held: boolean;
}

const bandOf = (percent: number): DecouplingBand | null =>
  BAND_EDGES.find(([, from, to]) => percent >= from && percent < to)?.[0] ??
  null;

function decoupling(ratios: readonly number[]): number | null {
  const mean = (from: number, to: number) =>
    ratios.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);
  const baseline = mean(BASELINE_MINUTE * 60, (BASELINE_MINUTE + 1) * 60);
  for (let m = BASELINE_MINUTE + 1; (m + 1) * 60 <= ratios.length; m++)
    if (mean(m * 60, (m + 1) * 60) > baseline * DRIFT) return (m + 1) * 60;
  return null;
}

export function findEfforts(
  samples: readonly EffortSample[],
  ftp: number,
): Effort[] {
  const out: Effort[] = [];
  let band: DecouplingBand | null = null;
  let ratios: number[] = [];
  let previous = Number.NEGATIVE_INFINITY;
  const close = () => {
    if (band && ratios.length >= MIN_EFFORT_SECONDS) {
      const decoupledAt = decoupling(ratios);
      out.push({
        band,
        seconds: ratios.length,
        decoupledAt,
        held: decoupledAt === null,
      });
    }
    band = null;
    ratios = [];
  };
  for (const s of samples) {
    if (s.ts - previous > MAX_STEP_MS) close();
    previous = s.ts;
    const next =
      s.power === null || s.heartRate === null || s.power <= 0 || ftp <= 0
        ? null
        : bandOf((s.power / ftp) * 100);
    if (next !== band) close();
    if (next === null || s.power === null || s.heartRate === null) continue;
    band = next;
    ratios.push(s.heartRate / s.power);
  }
  close();
  return out;
}

export interface RideEfforts {
  readonly startedAt: number;
  readonly efforts: readonly Effort[];
}

export function rideEfforts(
  id: string,
  lines: readonly string[],
  currentFtp: number,
): Effort[] {
  if (isOutdoorRideId(id)) {
    const imported = readOutdoorRide(lines);
    return imported ? findEfforts(imported.samples, currentFtp) : [];
  }
  const state = foldRideFile(lines);
  if (state.phase !== "finished")
    throw new Error("Only a finished Ride has efforts");
  return findEfforts(state.samples, state.ftp);
}

export async function storedEfforts(
  store: RideFileStore,
  rides: readonly { id: string; startedAt: number }[],
  currentFtp: number,
): Promise<RideEfforts[]> {
  const out: RideEfforts[] = [];
  for (const r of rides) {
    try {
      out.push({
        startedAt: r.startedAt,
        efforts: rideEfforts(r.id, await store.read(r.id), currentFtp),
      });
    } catch {
      continue;
    }
  }
  return out;
}

export interface BandLimit {
  readonly band: DecouplingBand;
  readonly seconds: number | null;
}

const dayNumber = (key: string): number =>
  Date.parse(`${key}T00:00:00Z`) / 86_400_000;

const localKey = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function bandLimits(
  rides: readonly RideEfforts[],
  today: string,
): BandLimit[] {
  const end = dayNumber(today);
  const inWindow = rides.filter((r) => {
    const age = end - dayNumber(localKey(r.startedAt));
    return age >= 0 && age < FITNESS_DAYS;
  });
  return DECOUPLING_BANDS.map((band) => {
    const values = inWindow
      .flatMap((r) => r.efforts)
      .filter((e) => e.band === band)
      .map((e) => e.decoupledAt ?? e.seconds)
      .sort((a, b) => a - b);
    if (values.length < MIN_EFFORTS) return { band, seconds: null };
    const mid = Math.floor(values.length / 2);
    const upper = values[mid] ?? 0;
    const lower = values[mid - 1] ?? upper;
    return {
      band,
      seconds: values.length % 2 === 1 ? upper : (lower + upper) / 2,
    };
  });
}
