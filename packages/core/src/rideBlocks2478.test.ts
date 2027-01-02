import { expect, it } from "vitest";
import { memoryRideFileStore, Ride, simulatedTurbo } from "./index.js";

const blocks = await import("./rideBlocks.js").catch(() => undefined);

async function record(
  text: string,
  first: number,
  script: (h: {
    run: (n: number, power: number) => void;
    r: Ride;
    advance: (ms: number) => void;
  }) => void,
  finish = true,
) {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "W",
    text,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file("r1"),
  });
  if (!started.ok) throw new Error(started.message);
  const r = started.ride;
  turbo.setPedalling(true);
  turbo.setPower(first);
  r.tick();
  const run = (n: number, power: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      turbo.setPower(power);
      r.tick();
    }
  };
  script({
    run,
    r,
    advance: (ms) => {
      now += ms;
    },
  });
  if (finish) r.finish();
  return store.read("r1");
}

it("2478-S1 a ramp is one straight slope and riding on one block", async () => {
  const lines = await record(
    "-10s ramp 40-70%\n-5s 100%\n-5s 50%",
    80,
    ({ run }) => {
      for (const p of [80, 86, 92, 98, 104, 110, 116, 122, 128, 134]) run(1, p);
      run(5, 190);
      run(5, 100);
      for (const p of [120, 120, 130, 130, 120]) run(1, p);
    },
  );
  expect(blocks?.rideBlocks(lines)).toEqual([
    { seconds: 10, fromPercent: 40, toPercent: 67 },
    { seconds: 5, fromPercent: 95, toPercent: 95 },
    { seconds: 5, fromPercent: 50, toPercent: 50 },
    { seconds: 5, fromPercent: 62, toPercent: 62 },
  ]);
});

it("2478-S2 stops, laps and skips shape the blocks", async () => {
  const lines = await record(
    "-10s 90%\n-10s 80%\n-10s 50%\n-10s 120%",
    180,
    ({ run, r, advance }) => {
      run(4, 180);
      r.pause();
      advance(3000);
      r.resume();
      run(6, 180);
      run(5, 160);
      r.lap();
      run(5, 160);
      run(4, 100);
      r.skip();
      run(10, 230);
      run(20, 100);
      run(10, 130);
    },
  );
  expect(blocks?.rideBlocks(lines)).toEqual([
    { seconds: 10, fromPercent: 90, toPercent: 90 },
    { seconds: 10, fromPercent: 80, toPercent: 80 },
    { seconds: 4, fromPercent: 50, toPercent: 50 },
    { seconds: 10, fromPercent: 115, toPercent: 115 },
    { seconds: 30, fromPercent: 55, toPercent: 55 },
  ]);
});

it("2478-S3 a Ride it cannot draw step by step gives null", async () => {
  const start = new Date(2030, 0, 3, 8).getTime();
  const outdoor = [
    JSON.stringify({
      type: "outdoor-ride",
      ts: start,
      ride: {
        identity: "a",
        startedAt: start,
        samples: Array.from({ length: 10 }, (_, i) => ({
          ts: start + i * 1000,
          power: 280,
          heartRate: null,
          cadence: null,
          speed: null,
          distance: null,
        })),
        summary: {
          durationSeconds: 10,
          elapsedSeconds: 10,
          averagePower: 280,
          averageHeartRate: null,
          averageCadence: null,
          maxPower: 280,
          maxHeartRate: null,
          averageSpeed: null,
          distanceMeters: null,
        },
        load: { load: 10, method: "power", ftp: 200, thresholdHeartRate: null },
      },
    }),
  ];
  const unfinished = await record(
    "-10s 90%",
    180,
    ({ run }) => run(5, 180),
    false,
  );
  const free = await record("-10s 90%", 180, ({ run, r }) => {
    r.skip();
    run(5, 100);
  });
  expect(blocks).toBeDefined();
  for (const lines of [outdoor, ["not json"], unfinished, free])
    expect(blocks?.rideBlocks(lines)).toBeNull();
});
