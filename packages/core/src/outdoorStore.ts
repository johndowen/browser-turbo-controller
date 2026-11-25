// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup

import { type Analysis, type ChartSeries, listRides } from "./analysis.js";
import { calculate } from "./calc.js";
import { importFit, type OutdoorRide } from "./fitImport.js";
import { manualOutdoorLoad, type Thresholds } from "./outdoorLoad.js";
import {
  type DeletedRides,
  importedServerId,
  type RideFileStore,
} from "./ridefile.js";

const OUTDOOR_TYPE = "outdoor-ride";
const LOAD_TYPE = "outdoor-load";
const META_TYPE = "outdoor-meta";
export const MAX_ENTERED_LOAD = 1000;
const ID_PREFIX = "outdoor:";
const GAP_MS = 1500;

interface OutdoorLine {
  readonly type: typeof OUTDOOR_TYPE;
  readonly ts: number;
  readonly ride: OutdoorRide;
}

export const outdoorRideId = (ride: OutdoorRide): string =>
  `${ID_PREFIX}${ride.identity}`;

export const isOutdoorRideId = (id: string): boolean =>
  id.startsWith(ID_PREFIX);

export function readOutdoorRide(lines: readonly string[]): OutdoorRide | null {
  const present = lines.filter((l) => l.trim() !== "");
  if (present.length === 0) return null;
  let ride: OutdoorRide;
  try {
    const first = JSON.parse(present[0]!) as Partial<OutdoorLine> | null;
    if (first?.type !== OUTDOOR_TYPE || !first.ride) return null;
    ride = first.ride;
  } catch {
    return null;
  }
  try {
    for (const line of present.slice(1)) {
      const next = JSON.parse(line) as {
        type?: string;
        load?: OutdoorRide["load"];
        name?: string;
        indoor?: boolean;
      } | null;
      if (next?.type === LOAD_TYPE && next.load)
        ride = { ...ride, load: next.load };
      if (next?.type === META_TYPE)
        ride = {
          ...ride,
          ...(typeof next.name === "string" && next.name !== ""
            ? { name: next.name }
            : {}),
          ...(typeof next.indoor === "boolean" ? { indoor: next.indoor } : {}),
        };
    }
  } catch {}
  return ride;
}

export type LoadSource = "power" | "heart rate" | "entered" | "none";

export const loadSourceOf = (ride: OutdoorRide): LoadSource => {
  const method = ride.load.method;
  return method === "manual" ? "entered" : method;
};

export type OutdoorAction =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export async function enterOutdoorLoad(
  store: RideFileStore,
  id: string,
  load: number,
  thresholds: Thresholds,
): Promise<OutdoorAction> {
  if (!isOutdoorRideId(id))
    return {
      ok: false,
      message: "Only an Outdoor Ride can have a Load typed in.",
    };
  if (!Number.isFinite(load) || load <= 0 || load > MAX_ENTERED_LOAD)
    return {
      ok: false,
      message: `Enter a Load above 0 and up to ${MAX_ENTERED_LOAD}.`,
    };
  const lines = await store.read(id);
  const ride = readOutdoorRide(lines);
  if (!ride) return { ok: false, message: "That Ride was not found." };
  if (ride.load.method !== "none")
    return { ok: false, message: "This Ride already has a Load." };
  const line = {
    type: LOAD_TYPE,
    ts: Date.now(),
    load: manualOutdoorLoad(load, thresholds),
  };
  store.file(id, lines).append(JSON.stringify(line));
  return { ok: true };
}

export async function deleteOutdoorRide(
  store: RideFileStore,
  id: string,
): Promise<OutdoorAction> {
  if (!isOutdoorRideId(id))
    return { ok: false, message: "Only an Outdoor Ride can be deleted here." };
  store.file(id, await store.read(id)).clear();
  return { ok: true };
}

function chartOf(ride: OutdoorRide): ChartSeries {
  const time: number[] = [];
  const power: (number | null)[] = [];
  const heartRate: (number | null)[] = [];
  const target: (number | null)[] = [];
  let previous: number | null = null;
  for (const s of ride.samples) {
    if (previous !== null && s.ts - previous > GAP_MS) {
      time.push((previous + 1000 - ride.startedAt) / 1000);
      power.push(null);
      heartRate.push(null);
      target.push(null);
    }
    time.push((s.ts - ride.startedAt) / 1000);
    power.push(s.power);
    heartRate.push(s.heartRate);
    target.push(null);
    previous = s.ts;
  }
  return { time, power, heartRate, target };
}

export function analyseOutdoorRide(ride: OutdoorRide): Analysis {
  const ftp = ride.load.ftp ?? 0;
  const watts = ride.samples.flatMap((s) =>
    s.power === null ? [] : [s.power],
  );
  return {
    name: outdoorName(ride),
    ftp,
    startedAt: ride.startedAt,
    elapsedSeconds: ride.summary.elapsedSeconds,
    ridden: ftp > 0 && watts.length > 0 ? calculate(watts, ftp) : null,
    planned: null,
    loadDifference: null,
    averageHeartRate: ride.summary.averageHeartRate,
    distanceMeters: ride.summary.distanceMeters,
    laps: [],
    groups: [],
    gaps: [],
    chart: chartOf(ride),
    outdoorLoad: {
      source: loadSourceOf(ride),
      load: ride.load.load,
      ...(ride.indoor ? { indoor: true } : {}),
    },
  };
}

export const outdoorName = (ride: OutdoorRide): string =>
  ride.name ??
  `Outdoor Ride ${new Date(ride.startedAt).toISOString().slice(0, 10)}`;

export async function classifySyncedRide(
  store: RideFileStore,
  id: string,
  meta: {
    readonly name?: string | undefined;
    readonly indoor?: boolean | undefined;
  },
): Promise<boolean> {
  if (!isOutdoorRideId(id)) return false;
  const lines = await store.read(id);
  const ride = readOutdoorRide(lines);
  if (!ride) return false;
  const name =
    meta.name !== undefined && meta.name !== "" ? meta.name : undefined;
  const nameChanged = name !== undefined && name !== ride.name;
  const indoorChanged =
    meta.indoor !== undefined && meta.indoor !== (ride.indoor ?? false);
  if (!nameChanged && !indoorChanged) return false;
  store.file(id, lines).append(
    JSON.stringify({
      type: META_TYPE,
      ts: Date.now(),
      ...(nameChanged ? { name } : {}),
      ...(indoorChanged ? { indoor: meta.indoor } : {}),
    }),
  );
  return true;
}

export interface FitFile {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly rideName?: string;
  readonly indoor?: boolean;
}

export type FileImport =
  | { readonly name: string; readonly status: "imported" }
  | {
      readonly name: string;
      readonly status: "duplicate";
      readonly message: string;
    }
  | {
      readonly name: string;
      readonly status: "recorded";
      readonly message: string;
    }
  | {
      readonly name: string;
      readonly status: "failed";
      readonly message: string;
    };

export const SAME_RIDE_WINDOW_MS = 2 * 60 * 1000;

export const startsSameRide = (a: number, b: number): boolean =>
  Math.abs(a - b) <= SAME_RIDE_WINDOW_MS;

const SAME_RIDE_ROUNDING_SECONDS = 2;

export interface RideFingerprint {
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly loadSource?: string;
  readonly laps?: readonly number[] | null;
}

const dayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const closeEnough = (a: number, b: number): boolean =>
  Math.abs(a - b) <= SAME_RIDE_ROUNDING_SECONDS;

export const isSameRide = (a: RideFingerprint, b: RideFingerprint): boolean => {
  if (startsSameRide(a.startedAt, b.startedAt)) return true;
  if (dayOf(a.startedAt) !== dayOf(b.startedAt)) return false;
  if (!closeEnough(a.durationSeconds, b.durationSeconds)) return false;
  if (
    a.load !== null &&
    b.load !== null &&
    a.loadSource !== undefined &&
    a.loadSource === b.loadSource &&
    Math.abs(a.load - b.load) > 1
  )
    return false;
  if (a.laps && b.laps) {
    if (a.laps.length !== b.laps.length) return false;
    if (!a.laps.every((l, i) => closeEnough(l, b.laps?.[i] ?? Number.NaN)))
      return false;
  }
  return true;
};

export const outdoorRideFingerprint = (ride: OutdoorRide): RideFingerprint => ({
  startedAt: ride.startedAt,
  durationSeconds: ride.summary.durationSeconds,
  load: ride.load.load,
  loadSource: loadSourceOf(ride),
  laps: null,
});

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export async function importFitFiles(
  files: readonly FitFile[],
  thresholds: Thresholds,
  store: RideFileStore,
  deleted?: DeletedRides,
): Promise<FileImport[]> {
  const results: FileImport[] = [];
  for (const { name, bytes, rideName, indoor } of files) {
    try {
      const result = importFit(bytes, thresholds);
      if (!result.ok) {
        results.push({ name, status: "failed", message: result.reason });
        continue;
      }
      const ride: OutdoorRide = {
        ...result.ride,
        ...(rideName ? { name: rideName } : {}),
        ...(indoor !== undefined ? { indoor } : {}),
      };
      const id = outdoorRideId(ride);
      if (deleted?.has(id) || deleted?.has(importedServerId(id))) {
        results.push({
          name,
          status: "recorded",
          message: "Deleted earlier, so it was not brought back",
        });
        continue;
      }
      if ((await store.ids()).includes(id)) {
        await classifySyncedRide(store, id, { name: rideName, indoor });
        results.push({
          name,
          status: "duplicate",
          message: "Already imported",
        });
        continue;
      }
      const incoming = outdoorRideFingerprint(ride);
      if ((await listRides(store)).some((r) => isSameRide(r, incoming))) {
        results.push({
          name,
          status: "recorded",
          message: "Already in the app",
        });
        continue;
      }
      const line: OutdoorLine = {
        type: OUTDOOR_TYPE,
        ts: ride.startedAt,
        ride,
      };
      store.file(id).append(JSON.stringify(line));
      results.push({ name, status: "imported" });
    } catch (e) {
      results.push({ name, status: "failed", message: errorMessage(e) });
    }
  }
  return results;
}
