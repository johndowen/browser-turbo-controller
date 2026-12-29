import { describe, expect, it } from "vitest";
import type { OutdoorRide } from "./index.js";
import * as mod from "./index.js";

const P = [100, 100, 250, 250, 300, 300];
const H = [120, 120, 150, 150, 170, 170];
const LAT = [51.5, 51.501, 51.502, undefined, 51.504, 51.505];
const LNG = [-0.1, -0.101, -0.102, undefined, -0.104, -0.105];

function ride(
  power: (number | null)[],
  heart: (number | null)[],
  ftp: number | null,
  positioned = true,
): OutdoorRide {
  return {
    identity: "x",
    summary: {
      durationSeconds: 5,
      elapsedSeconds: 5,
      averagePower: null,
      averageHeartRate: null,
      averageCadence: null,
      maxPower: null,
      maxHeartRate: null,
      averageSpeed: null,
      distanceMeters: null,
    },
    startedAt: 0,
    load: { load: 0, method: "power", ftp, thresholdHeartRate: 170 },
    samples: P.map((_, i) => ({
      ts: i * 1000,
      power: power[i] ?? null,
      heartRate: heart[i] ?? null,
      cadence: null,
      speed: null,
      distance: null,
      ...(positioned && LAT[i] !== undefined && LNG[i] !== undefined
        ? { lat: LAT[i], lng: LNG[i] }
        : {}),
    })),
  };
}
const nulls = [null, null, null, null, null, null];

describe("2200-S1 route colouring", () => {
  it("2200-S1 colours the route by power, heart rate or nothing", () => {
    expect(typeof mod?.routeColouring).toBe("function");
    const b = [-0.105, 51.5, -0.1, 51.505];
    expect(mod.routeColouring(ride(P, H, 200))).toEqual({
      by: "power",
      stretches: [
        {
          zone: 0,
          points: [
            [-0.1, 51.5],
            [-0.101, 51.501],
          ],
        },
        {
          zone: 1,
          points: [
            [-0.101, 51.501],
            [-0.102, 51.502],
          ],
        },
        {
          zone: 5,
          points: [
            [-0.104, 51.504],
            [-0.105, 51.505],
          ],
        },
      ],
      bounds: b,
    });
    const hr = {
      by: "heart rate",
      stretches: [
        {
          zone: 0,
          points: [
            [-0.1, 51.5],
            [-0.101, 51.501],
            [-0.102, 51.502],
          ],
        },
        {
          zone: 3,
          points: [
            [-0.104, 51.504],
            [-0.105, 51.505],
          ],
        },
      ],
      bounds: b,
    };
    expect(mod.routeColouring(ride(P, H, null))).toEqual(hr);
    expect(mod.routeColouring(ride(nulls, H, 200))).toEqual(hr);
    expect(mod.routeColouring(ride(nulls, nulls, 200))).toEqual({
      by: "none",
      stretches: [
        {
          zone: null,
          points: [
            [-0.1, 51.5],
            [-0.101, 51.501],
            [-0.102, 51.502],
          ],
        },
        {
          zone: null,
          points: [
            [-0.104, 51.504],
            [-0.105, 51.505],
          ],
        },
      ],
      bounds: b,
    });
    expect(mod.routeColouring(ride(P, H, 200, false))).toEqual({
      by: "power",
      stretches: [],
      bounds: null,
    });
    expect(mod.MAP_ZONE_COLOURS).toEqual([
      "#81b0b0",
      "#7eb484",
      "#bda566",
      "#d39a6a",
      "#e18d8d",
      "#be98dc",
      "#e481b6",
    ]);
  });
});

const LATS = [51.5, 51.501, 51.502, 51.503, 51.504, 51.505];
const LNGS = [-0.1, -0.101, -0.102, -0.103, -0.104, -0.105];

describe("2202-S1 route colouring over 3 or 30 seconds", () => {
  it("2202-S1 averages over seconds of ts, not samples", () => {
    expect(typeof mod?.routeColouring).toBe("function");
    const pw = [100, 100, 100, 400, 400, 400];
    const ts = [0, 10000, 20000, 25000, 26000, 27000];
    const base = ride(pw, nulls, 200);
    const burst: OutdoorRide = {
      ...base,
      samples: base.samples.map((s, i) => ({
        ...s,
        ts: ts[i] ?? 0,
        lat: LATS[i] ?? 0,
        lng: LNGS[i] ?? 0,
      })),
    };
    const b: [number, number, number, number] = [-0.105, 51.5, -0.1, 51.505];
    const p = (i: number): [number, number] => [LNGS[i] ?? 0, LATS[i] ?? 0];
    const short = {
      by: "power",
      stretches: [
        { zone: 0, points: [p(0), p(1), p(2)] },
        { zone: 6, points: [p(2), p(3), p(4), p(5)] },
      ],
      bounds: b,
    };
    expect(mod.routeColouring(burst)).toEqual(short);
    expect(mod.routeColouring(burst, 3)).toEqual(short);
    expect(mod.routeColouring(burst, 30)).toEqual({
      by: "power",
      stretches: [
        { zone: 0, points: [p(0), p(1), p(2)] },
        { zone: 2, points: [p(2), p(3)] },
        { zone: 4, points: [p(3), p(4)] },
        { zone: 5, points: [p(4), p(5)] },
      ],
      bounds: b,
    });
  });
});

describe("2204-S1 route points", () => {
  it("2204-S1 gives each positioned sample with its power, heart rate and speed", () => {
    expect(typeof mod?.routePoints).toBe("function");
    const base = ride(P, H, 200);
    const speeds = [5, 7.5, 6, 8, 10, null];
    const r = {
      ...base,
      startedAt: 60_000,
      samples: base.samples.map((s, i) => ({
        ...s,
        ts: 60_000 + i * 1000,
        speed: speeds[i] ?? null,
      })),
    };
    expect(mod.routePoints(r)).toEqual([
      { at: 0, lng: -0.1, lat: 51.5, power: 100, heartRate: 120, speed: 5 },
      {
        at: 1,
        lng: -0.101,
        lat: 51.501,
        power: 100,
        heartRate: 120,
        speed: 7.5,
      },
      { at: 2, lng: -0.102, lat: 51.502, power: 250, heartRate: 150, speed: 6 },
      {
        at: 4,
        lng: -0.104,
        lat: 51.504,
        power: 300,
        heartRate: 170,
        speed: 10,
      },
      {
        at: 5,
        lng: -0.105,
        lat: 51.505,
        power: 300,
        heartRate: 170,
        speed: null,
      },
    ]);
    expect(mod.routePoints(ride(P, H, 200, false))).toEqual([]);
  });
});

const shapeRide = (
  ts: number[],
  power: number[],
  at: ([number, number] | null)[],
  ftp: number | null,
): OutdoorRide => ({
  ...ride([], [], 200),
  load: { load: 0, method: "power", ftp, thresholdHeartRate: null },
  samples: ts.map((t, i) => {
    const p = at[i];
    return {
      ts: t,
      power: power[i] ?? null,
      heartRate: null,
      cadence: null,
      speed: null,
      distance: null,
      ...(p ? { lat: p[0], lng: p[1] } : {}),
    };
  }),
});

it("2213-S1 the route shape is at most 64 points, rounded, with 30-second zones", () => {
  expect(typeof mod?.routeShape).toBe("function");
  const at: ([number, number] | null)[] = [
    [51.500004, -0.100004],
    null,
    [51.50126, -0.10049],
    [51.502, -0.101],
  ];
  const trip = shapeRide(
    [0, 10000, 20000, 50000],
    [100, 300, 200, 400],
    at,
    200,
  );
  const bare = shapeRide(
    [0, 10000, 20000, 50000],
    [100, 300, 200, 400],
    at,
    null,
  );
  const idx = Array.from({ length: 127 }, (_, j) => j);
  const long = shapeRide(
    idx.map((j) => j * 1000),
    idx.map(() => 100),
    idx.map((j) => [51 + j * 0.001, -1 - j * 0.001]),
    200,
  );
  const dot = { ...trip, samples: trip.samples.slice(0, 1) };
  expect(mod.routeShape(trip)).toEqual([
    [-0.1, 51.5, 0],
    [-0.1005, 51.5013, 3],
    [-0.101, 51.502, 6],
  ]);
  expect(mod.routeShape(bare)).toEqual([
    [-0.1, 51.5, null],
    [-0.1005, 51.5013, null],
    [-0.101, 51.502, null],
  ]);
  const l = mod.routeShape(long);
  expect(l?.length).toBe(64);
  expect([l?.[0], l?.[1], l?.[63]]).toEqual([
    [-1, 51, 0],
    [-1.002, 51.002, 0],
    [-1.126, 51.126, 0],
  ]);
  expect(mod.routeShape(dot)).toBeNull();
});
