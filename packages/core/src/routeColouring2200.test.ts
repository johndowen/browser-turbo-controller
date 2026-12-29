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
