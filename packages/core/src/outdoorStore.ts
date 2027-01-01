// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup

import { type Analysis, type ChartSeries, listRides } from "./analysis.js";
import { calculate } from "./calc.js";
import { importFit, type OutdoorRide } from "./fitImport.js";
import { manualOutdoorLoad, type Thresholds } from "./outdoorLoad.js";
import type { RideFileStore } from "./ridefile.js";
import { isSameRide, type RideFingerprint } from "./rideMatch.js";

const OUTDOOR_TYPE = "outdoor-ride";
const LOAD_TYPE = "outdoor-load";
const META_TYPE = "outdoor-meta";
const ROUTE_TYPE = "outdoor-route";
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
        points?: unknown;
      } | null;
      if (next?.type === ROUTE_TYPE && Array.isArray(next.points)) {
        const at = new Map<number, [number, number]>();
        for (const p of next.points as unknown[]) {
          if (Array.isArray(p) && p.length === 3) at.set(p[0], [p[1], p[2]]);
        }
        ride = {
          ...ride,
          samples: ride.samples.map((s) => {
            const pos = at.get(s.ts);
            return pos && s.lat === undefined
              ? { ...s, lat: pos[0], lng: pos[1] }
              : s;
          }),
        };
      }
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
  const cadence: (number | null)[] = [];
  let previous: number | null = null;
  for (const s of ride.samples) {
    if (previous !== null && s.ts - previous > GAP_MS) {
      time.push((previous + 1000 - ride.startedAt) / 1000);
      power.push(null);
      heartRate.push(null);
      target.push(null);
      cadence.push(null);
    }
    time.push((s.ts - ride.startedAt) / 1000);
    power.push(s.power);
    heartRate.push(s.heartRate);
    target.push(null);
    cadence.push(s.cadence);
    previous = s.ts;
  }
  return { time, power, heartRate, target, cadence };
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
  | { readonly name: string; readonly status: "route-added" }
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

const outdoorRideFingerprint = (ride: OutdoorRide): RideFingerprint => ({
  startedAt: ride.startedAt,
  durationSeconds: ride.summary.durationSeconds,
  load: ride.load.load,
  loadSource: loadSourceOf(ride),
  laps: null,
});

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export type AccountRideFingerprint = {
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
};

const UNREADABLE_ACCOUNT =
  "Could not read the Rides on your account, so nothing was brought in. Check your connection and try again.";

export type AccountRoute = (
  id: string,
  line: string | null,
) => Promise<"added" | "held" | "absent">;

export async function importFitFiles(
  files: readonly FitFile[],
  thresholds: Thresholds,
  store: RideFileStore,
  isDeleted?: (id: string) => boolean | Promise<boolean>,
  account?: AccountRoute,
  accountRides?: () => Promise<readonly AccountRideFingerprint[]>,
): Promise<FileImport[]> {
  const results: FileImport[] = [];
  let onAccount: readonly AccountRideFingerprint[] = [];
  if (accountRides) {
    try {
      onAccount = await accountRides();
    } catch {
      return files.map(({ name }) => ({
        name,
        status: "failed" as const,
        message: UNREADABLE_ACCOUNT,
      }));
    }
  }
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
      if (isDeleted && (await isDeleted(id))) {
        results.push({
          name,
          status: "recorded",
          message: "Deleted earlier, so it was not brought back",
        });
        continue;
      }
      if ((await store.ids()).includes(id)) {
        const lines = await store.read(id);
        const held = readOutdoorRide(lines);
        const points = ride.samples
          .filter((s) => s.lat !== undefined && s.lng !== undefined)
          .map((s) => [s.ts, s.lat, s.lng]);
        if (
          held &&
          points.length > 0 &&
          !held.samples.some((s) => s.lat !== undefined)
        ) {
          store
            .file(id, lines)
            .append(
              JSON.stringify({ type: ROUTE_TYPE, ts: ride.startedAt, points }),
            );
          results.push({ name, status: "route-added" });
          continue;
        }
        await classifySyncedRide(store, id, { name: rideName, indoor });
        results.push({
          name,
          status: "duplicate",
          message: "Already imported",
        });
        continue;
      }
      if (account) {
        const route = ride.samples
          .filter((s) => s.lat !== undefined && s.lng !== undefined)
          .map((s) => [s.ts, s.lat, s.lng]);
        const line =
          route.length > 0
            ? JSON.stringify({
                type: ROUTE_TYPE,
                ts: ride.startedAt,
                points: route,
              })
            : null;
        const answer = await account(id, line);
        if (answer === "added") {
          results.push({ name, status: "route-added" });
          continue;
        }
        if (answer === "held") {
          results.push({
            name,
            status: "duplicate",
            message: "Already imported",
          });
          continue;
        }
      }
      const incoming = outdoorRideFingerprint(ride);
      if (
        (await listRides(store)).some((r) => isSameRide(r, incoming)) ||
        onAccount.some((r) => isSameRide(r, incoming))
      ) {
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
