/**
 * Outdoor Rides in the Ride File store. An Outdoor Ride is kept as a single-line
 * Ride File, so storing it is one write: whole or not at all. Its id comes from its
 * identity, so the same FIT file always lands on the same id and a second Import
 * is recognised as a duplicate. Because it is a Ride File it is backed up, restored,
 * listed on the Calendar and counted in Fitness like any other Ride.
 */
import { calculate } from "./calc.js";
import type { Analysis, ChartSeries } from "./analysis.js";
import { importFit, type OutdoorRide } from "./fitImport.js";
import type { Thresholds } from "./outdoorLoad.js";
import type { RideFileStore } from "./ridefile.js";

const OUTDOOR_TYPE = "outdoor-ride";
const ID_PREFIX = "outdoor:";
/** More than a missed second apart means a pause: a null point breaks the chart's line. */
const GAP_MS = 1500;

interface OutdoorLine {
  readonly type: typeof OUTDOOR_TYPE;
  readonly ts: number;
  readonly ride: OutdoorRide;
}

/** The Ride File id an Outdoor Ride is stored under. */
export const outdoorRideId = (ride: OutdoorRide): string => `${ID_PREFIX}${ride.identity}`;

/** True for the id of an Outdoor Ride, which has no Workout to export or Upload as a FIT file. */
export const isOutdoorRideId = (id: string): boolean => id.startsWith(ID_PREFIX);

/** The Outdoor Ride in a Ride File's lines, or null when the file is an Indoor Ride's. */
export function readOutdoorRide(lines: readonly string[]): OutdoorRide | null {
  const first = lines.find((l) => l.trim() !== "");
  if (first === undefined) return null;
  try {
    const parsed = JSON.parse(first) as Partial<OutdoorLine> | null;
    return parsed?.type === OUTDOOR_TYPE && parsed.ride ? parsed.ride : null;
  } catch {
    return null;
  }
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

/** Analysis of an Outdoor Ride: headline numbers and chart, with no Laps, plan or target. */
export function analyseOutdoorRide(ride: OutdoorRide): Analysis {
  const ftp = ride.load.ftp ?? 0;
  const watts = ride.samples.flatMap((s) => (s.power === null ? [] : [s.power]));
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
  };
}

/** What the Calendar calls an Outdoor Ride. */
export const outdoorName = (ride: OutdoorRide): string => `Outdoor Ride ${new Date(ride.startedAt).toISOString().slice(0, 10)}`;

export interface FitFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export type FileImport =
  | { readonly name: string; readonly status: "imported" }
  | { readonly name: string; readonly status: "duplicate"; readonly message: string }
  | { readonly name: string; readonly status: "failed"; readonly message: string };

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Imports each FIT file in turn. A file that is already stored (same identity) is
 * skipped; a bad file fails with a reason; neither stops the others.
 */
export async function importFitFiles(files: readonly FitFile[], thresholds: Thresholds, store: RideFileStore): Promise<FileImport[]> {
  const results: FileImport[] = [];
  for (const { name, bytes } of files) {
    try {
      const result = importFit(bytes, thresholds);
      if (!result.ok) {
        results.push({ name, status: "failed", message: result.reason });
        continue;
      }
      const id = outdoorRideId(result.ride);
      if ((await store.ids()).includes(id)) {
        results.push({ name, status: "duplicate", message: "Already imported" });
        continue;
      }
      const line: OutdoorLine = { type: OUTDOOR_TYPE, ts: result.ride.startedAt, ride: result.ride };
      store.file(id).append(JSON.stringify(line));
      results.push({ name, status: "imported" });
    } catch (e) {
      results.push({ name, status: "failed", message: errorMessage(e) });
    }
  }
  return results;
}
