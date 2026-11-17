import { describe, expect, it } from "vitest";
import {
  memoryRideFileStore,
  powerBests,
  type RideBests,
  rideBests,
  storedRideBests,
} from "./index.js";

const burst = (start: number, watts: number[]) =>
  watts.map((power, i) => ({ ts: start + i * 1000, power }));

describe("rideBests", () => {
  it("finds the highest average over a continuous window of each length", () => {
    const watts = [
      ...Array(200).fill(100),
      ...Array(60).fill(300),
      ...Array(200).fill(100),
    ];
    const [s5, m1, m5, m20] = rideBests(burst(0, watts));
    expect(s5).toBe(300);
    expect(m1).toBe(300);
    expect(m5).toBeCloseTo((60 * 300 + 240 * 100) / 300);
    expect(m20).toBeNull();
  });

  it("is broken by a pause, so separate bursts never add up", () => {
    const samples = [
      ...burst(0, Array(3).fill(400)),
      ...burst(60_000, Array(3).fill(400)),
    ];
    expect(rideBests(samples)[0]).toBeNull();
  });

  it("gives no best for a Ride shorter than the duration", () => {
    expect(rideBests(burst(0, Array(59).fill(200)))[1]).toBeNull();
    expect(rideBests(burst(0, Array(60).fill(200)))[1]).toBe(200);
  });
});

describe("powerBests", () => {
  const day = (d: number) => new Date(2030, 0, d, 8).getTime();
  const rides: RideBests[] = [
    {
      id: "a",
      startedAt: day(1),
      bests: [300, null, null, null],
      outdoor: false,
    },
    {
      id: "b",
      startedAt: day(5),
      bests: [300, 200, null, null],
      outdoor: false,
    },
    {
      id: "c",
      startedAt: day(9),
      bests: [250, null, null, null],
      outdoor: false,
    },
  ];
  it("shows the most recent Ride on a tie and nothing made up", () => {
    const r = powerBests(rides, null);
    expect(r[0]?.best?.rideId).toBe("b");
    expect(r[2]?.best).toBeNull();
  });
  it("follows the range", () => {
    expect(powerBests(rides, "2030-01-06")[0]?.best?.rideId).toBe("c");
    expect(powerBests(rides, "2030-01-06")[1]?.best).toBeNull();
  });
});

describe("storedRideBests with Outdoor Rides", () => {
  const start = new Date(2030, 0, 3, 8).getTime();
  const outdoorLines = (
    identity: string,
    startedAt: number,
    power: number | null,
    indoor = false,
  ) => [
    JSON.stringify({
      type: "outdoor-ride",
      ts: startedAt,
      ride: {
        identity,
        startedAt,
        samples: Array.from({ length: 10 }, (_, i) => ({
          ts: startedAt + i * 1000,
          power,
          heartRate: null,
          cadence: null,
          speed: null,
          distance: null,
        })),
        summary: {
          durationSeconds: 10,
          elapsedSeconds: 10,
          averagePower: power,
          averageHeartRate: null,
          averageCadence: null,
          maxPower: power,
          maxHeartRate: null,
          averageSpeed: null,
          distanceMeters: null,
        },
        load: { load: 10, method: "power", ftp: 200, thresholdHeartRate: null },
        ...(indoor ? { indoor: true } : {}),
      },
    }),
  ];
  const run = async (
    files: {
      id: string;
      startedAt: number;
      lines: string[];
      outdoor: boolean;
    }[],
  ) => {
    const store = memoryRideFileStore();
    for (const f of files) {
      const h = store.file(f.id);
      for (const l of f.lines) h.append(l);
    }
    return storedRideBests(store, files);
  };

  it("an Outdoor Ride with power supplies a best tagged Outdoor", async () => {
    const rides = await run([
      {
        id: "outdoor:a",
        startedAt: start,
        lines: outdoorLines("a", start, 280),
        outdoor: true,
      },
    ]);
    const best = powerBests(rides, null)[0]?.best;
    expect(best?.watts).toBe(280);
    expect(best?.outdoor).toBe(true);
  });

  it("an Outdoor Ride without power supplies nothing and does not throw", async () => {
    const rides = await run([
      {
        id: "outdoor:b",
        startedAt: start,
        lines: outdoorLines("b", start, null),
        outdoor: true,
      },
    ]);
    expect(powerBests(rides, null).every((p) => p.best === null)).toBe(true);
  });

  it("on a tie the most recent Ride shows with its own tag state", async () => {
    const later = start + 86_400_000;
    const rides = await run([
      {
        id: "outdoor:c",
        startedAt: start,
        lines: outdoorLines("c", start, 250),
        outdoor: true,
      },
      {
        id: "outdoor:d",
        startedAt: later,
        lines: outdoorLines("d", later, 250, true),
        outdoor: false,
      },
    ]);
    const best = powerBests(rides, null)[0]?.best;
    expect(best?.rideId).toBe("outdoor:d");
    expect(best?.outdoor).toBe(false);
    const swapped = await run([
      {
        id: "outdoor:e",
        startedAt: later,
        lines: outdoorLines("e", later, 250),
        outdoor: true,
      },
      {
        id: "outdoor:f",
        startedAt: start,
        lines: outdoorLines("f", start, 250, true),
        outdoor: false,
      },
    ]);
    expect(powerBests(swapped, null)[0]?.best?.outdoor).toBe(true);
  });
});
