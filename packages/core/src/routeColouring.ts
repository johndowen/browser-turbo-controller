import type { OutdoorRide } from "./fitImport.js";
import { heartRateZoneOfBpm } from "./workout.js";
import { zoneOf } from "./zones.js";

export const MAP_ZONE_COLOURS: readonly string[] = [
  "#81b0b0",
  "#7eb484",
  "#bda566",
  "#d39a6a",
  "#e18d8d",
  "#be98dc",
  "#e481b6",
];

export interface RouteStretch {
  readonly zone: number | null;
  readonly points: [number, number][];
}

export interface RouteColouring {
  readonly by: "power" | "heart rate" | "none";
  readonly stretches: RouteStretch[];
  readonly bounds: [number, number, number, number] | null;
}

function windowMean(
  values: readonly (number | null)[],
  times: readonly number[],
  at: number,
  seconds: number,
): number | null {
  let sum = 0;
  let count = 0;
  const from = (times[at] ?? 0) - seconds * 1000;
  for (let i = at; i >= 0 && (times[i] ?? 0) > from; i--) {
    const v = values[i];
    if (v !== null && v !== undefined) {
      sum += v;
      count++;
    }
  }
  return count === 0 ? null : sum / count;
}

function zoneWorking(ride: OutdoorRide, seconds: number) {
  const samples = ride.samples;
  const { ftp, thresholdHeartRate } = ride.load;
  const times = samples.map((s) => s.ts);
  const power = samples.map((s) => s.power);
  const heart = samples.map((s) => s.heartRate);
  const hasPower = (ftp ?? 0) > 0 && power.some((v) => v !== null);
  const hasHeart =
    (thresholdHeartRate ?? 0) > 0 && heart.some((v) => v !== null);
  let by: RouteColouring["by"] = "none";
  if (hasPower) by = "power";
  else if (hasHeart) by = "heart rate";
  const zoneAt = (i: number): number | null => {
    if (by === "power") {
      const m = windowMean(power, times, i, seconds);
      return m === null || !ftp ? null : zoneOf((m / ftp) * 100);
    }
    if (by === "heart rate") {
      const m = windowMean(heart, times, i, seconds);
      if (m === null) return null;
      const z = heartRateZoneOfBpm(m, thresholdHeartRate);
      return z === null ? null : z - 1;
    }
    return null;
  };
  return { by, zoneAt };
}

export type RouteShapePoint = readonly [number, number, number | null];

const SHAPE_POINTS = 64;
const round4 = (v: number) => Math.round(v * 1e4) / 1e4;

export function routeShape(ride: OutdoorRide): RouteShapePoint[] | null {
  const { zoneAt } = zoneWorking(ride, 30);
  const placed: { lat: number; lng: number; at: number }[] = [];
  ride.samples.forEach((s, at) => {
    if (s.lat !== undefined && s.lng !== undefined)
      placed.push({ lat: s.lat, lng: s.lng, at });
  });
  const n = placed.length;
  if (n < 2) return null;
  const chosen =
    n <= SHAPE_POINTS
      ? placed
      : Array.from({ length: SHAPE_POINTS }, (_, i) => {
          const hit = placed[Math.round((i * (n - 1)) / (SHAPE_POINTS - 1))];
          return hit ?? placed[0];
        });
  const out: RouteShapePoint[] = [];
  for (const p of chosen) {
    if (!p) continue;
    out.push([round4(p.lng), round4(p.lat), zoneAt(p.at)]);
  }
  return out;
}

export function routeColouring(ride: OutdoorRide, seconds = 3): RouteColouring {
  const samples = ride.samples;
  const { by, zoneAt } = zoneWorking(ride, seconds);
  const stretches: RouteStretch[] = [];
  let bounds: [number, number, number, number] | null = null;
  let last: RouteStretch | null = null;
  samples.forEach((s, i) => {
    if (s.lat === undefined || s.lng === undefined) {
      last = null;
      return;
    }
    const point: [number, number] = [s.lng, s.lat];
    bounds = bounds
      ? [
          Math.min(bounds[0], s.lng),
          Math.min(bounds[1], s.lat),
          Math.max(bounds[2], s.lng),
          Math.max(bounds[3], s.lat),
        ]
      : [s.lng, s.lat, s.lng, s.lat];
    const prev = samples[i - 1];
    if (prev && prev.lat !== undefined && prev.lng !== undefined) {
      const zone = zoneAt(i);
      if (last && last.zone === zone) last.points.push(point);
      else {
        last = { zone, points: [[prev.lng, prev.lat], point] };
        stretches.push(last);
      }
    }
  });
  return { by, stretches, bounds };
}

export interface RoutePoint {
  readonly at: number;
  readonly lng: number;
  readonly lat: number;
  readonly power: number | null;
  readonly heartRate: number | null;
  readonly speed: number | null;
}

export function routePoints(ride: OutdoorRide): RoutePoint[] {
  const first = ride.samples[0]?.ts ?? 0;
  const out: RoutePoint[] = [];
  for (const s of ride.samples) {
    if (s.lat === undefined || s.lng === undefined) continue;
    out.push({
      at: Math.round((s.ts - first) / 1000),
      lng: s.lng,
      lat: s.lat,
      power: s.power,
      heartRate: s.heartRate,
      speed: s.speed,
    });
  }
  return out;
}
