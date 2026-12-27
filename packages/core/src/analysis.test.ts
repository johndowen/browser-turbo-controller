// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  analyseRide,
  calculate,
  listRides,
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
const WORKOUT = `Warmup
-30s 50%

Sets 3x
-20s 150%
-40s 50%`;

function ride(opts: { pause?: boolean; crash?: boolean } = {}) {
  const store = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(140);
  const started = Ride.start({
    name: "Over-unders",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: strap,
    clock,
    file: store.file("r1"),
  });
  if (!started.ok) throw new Error(started.message);
  const r = started.ride;
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      r.tick();
    }
  };
  turbo.setPedalling(true);
  turbo.setPower(150);
  r.tick();
  run(40);
  if (opts.pause) {
    r.pause();
    now += 30_000;
    r.resume();
  }
  run(200);
  r.finish();
  return { store, state: r.state };
}

describe("analyseRide", () => {
  it("headline numbers equal the calculation module applied to the recorded power", async () => {
    const { store, state } = ride();
    const a = analyseRide(await store.read("r1"));
    expect(a.ridden).toEqual(
      calculate(
        state.samples.map((s) => s.power),
        FTP,
      ),
    );
    expect(a.ridden?.durationSeconds).toBe(state.samples.length);
  });

  it("compares planned and ridden Load for the same Workout", async () => {
    const { store } = ride();
    const a = analyseRide(await store.read("r1"));
    expect(a.planned?.durationSeconds).toBe(210);
    expect(a.loadDifference).toBeCloseTo(a.ridden!.load - a.planned!.load, 9);
  });

  it("groups repeated Laps and the group totals match the individual Laps", async () => {
    const { store } = ride();
    const a = analyseRide(await store.read("r1"));
    const group = a.groups.find((g) => g.laps.length > 1);
    expect(group).toBeDefined();
    expect(group!.label).toBe("3 x 20s/40s");
    const power = group!.laps.reduce(
      (sum, l) => sum + l.averagePower! * l.sampleCount,
      0,
    );
    const n = group!.laps.reduce((sum, l) => sum + l.sampleCount, 0);
    expect(group!.sampleCount).toBe(n);
    expect(group!.averagePower).toBeCloseTo(power / n, 9);
    expect(a.groups.flatMap((g) => g.laps)).toHaveLength(a.laps.length);
  });

  it("reports how closely the target was hit per Lap", async () => {
    const { store } = ride();
    const a = analyseRide(await store.read("r1"));
    const lap = a.laps[0]!;
    expect(lap.targetAccuracy).toBeCloseTo(
      (lap.averagePower! / lap.averageTarget!) * 100,
      9,
    );
    expect(lap.averageHeartRate).toBe(140);
  });

  it("shows pause gaps and leaves them out of the averages", async () => {
    const plain = analyseRide(await ride().store.read("r1"));
    const paused = analyseRide(await ride({ pause: true }).store.read("r1"));
    expect(paused.gaps).toHaveLength(1);
    expect(paused.gaps[0]).toMatchObject({ reason: "rider", seconds: 30 });
    expect(paused.ridden?.durationSeconds).toBe(plain.ridden?.durationSeconds);
    expect(paused.elapsedSeconds).toBe(plain.elapsedSeconds + 30);
  });

  it("charts time with a break at every gap", async () => {
    const a = analyseRide(await ride({ pause: true }).store.read("r1"));
    const { time, power } = a.chart;
    expect(power).toContain(null);
    expect(time).toHaveLength(power.length);
    expect(time.every((t, i) => i === 0 || t > time[i - 1]!)).toBe(true);
  });

  it("refuses an unfinished or unreadable Ride File", () => {
    expect(() => analyseRide(["not json"])).toThrow();
  });
});

describe("listRides", () => {
  it("lists finished Rides newest first and skips unfinished ones", async () => {
    const store = memoryRideFileStore();
    const mk = (id: string, t0: number, finish: boolean) => {
      let now = t0;
      const turbo = simulatedTurbo();
      const s = Ride.start({
        name: id,
        text: "-1m 50%",
        ftp: FTP,
        turbo,
        heartRateStrap: null,
        clock: { now: () => now },
        file: store.file(id),
      });
      if (!s.ok) throw new Error(s.message);
      turbo.setPedalling(true);
      turbo.setPower(100);
      s.ride.tick();
      now += 1000;
      s.ride.tick();
      if (finish) s.ride.finish();
    };
    mk("old", 1_000_000, true);
    mk("new", 2_000_000, true);
    mk("open", 3_000_000, false);
    const list = await listRides(store);
    expect(list.map((r) => r.id)).toEqual(["new", "old"]);
    expect(list[0]).toMatchObject({ name: "new", startedAt: 2_000_000 });
    expect(list[0]!.load).not.toBeNull();
    expect(list[0]).toMatchObject({
      averagePower: 100,
      averageHeartRate: null,
    });
    expect(list[0]!.distanceMeters).toBeGreaterThan(0);
    expect(list[0]!.powerGraph.length).toBeGreaterThan(0);
    expect(list[0]!.powerGraph[0]).toMatchObject({ percentOfFtp: 50, zone: 0 });
  });
});

describe("2141-S1 the chart carries cadence", () => {
  it("2141-S1 cadence lines up with power, null at the gaps", async () => {
    const { store } = ride({ pause: true });
    const a = analyseRide(await store.read("r1"));
    expect(a.chart.cadence?.length).toBe(a.chart.power.length);
    a.chart.power.forEach((p, i) => {
      if (p === null) expect(a.chart.cadence?.[i]).toBeNull();
    });
    const t0 = 1_700_000_000_000;
    const sample = (s: number, cadence: number) => ({
      ts: t0 + s * 1000,
      power: 150,
      heartRate: 140,
      cadence,
      speed: null,
      distance: null,
    });
    const outdoor = {
      identity: "x",
      startedAt: t0,
      samples: [sample(0, 90), sample(1, 85), sample(6, 80)],
      summary: {},
      load: {},
    };
    const o = analyseRide([
      JSON.stringify({ type: "outdoor-ride", ts: 1, ride: outdoor }),
    ]);
    expect(o.chart.cadence).toEqual([90, 85, null, 80]);
    expect(o.chart.power.length).toBe(4);
  });
});
