import { describe, expect, it } from "vitest";
import {
  bandLimits,
  type Effort,
  type EffortSample,
  findEfforts,
  memoryRideFileStore,
  Ride,
  rideEfforts,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
type Seg = {
  seconds: number;
  pct: number;
  ratio?: (second: number) => number;
  noHrAt?: number;
};
const build = (segs: Seg[]): EffortSample[] => {
  const out: EffortSample[] = [];
  let ts = 1_700_000_000_000;
  for (const g of segs) {
    ts += 10_000;
    for (let i = 0; i < g.seconds; i++) {
      const power = (g.pct / 100) * FTP;
      out.push({
        ts,
        power,
        heartRate: g.noHrAt === i ? null : power * (g.ratio?.(i) ?? 0.6),
      });
      ts += 1000;
    }
  }
  return out;
};
const drift = (pct: number) => (s: number) => (s >= 660 ? 0.6 * pct : 0.6);

describe("1279 decoupling", () => {
  it("1279-S1 a 6% rise from 11:00 decouples at 720 s; a flat or 4% rise is held", () => {
    const [e] = findEfforts(
      build([{ seconds: 1200, pct: 100, ratio: drift(1.06) }]),
      FTP,
    );
    expect(e).toMatchObject({ band: "Z4", decoupledAt: 720, held: false });
    for (const pct of [1, 1.04]) {
      const [h] = findEfforts(
        build([{ seconds: 1200, pct: 100, ratio: drift(pct) }]),
        FTP,
      );
      expect(h).toMatchObject({
        band: "Z4",
        decoupledAt: null,
        held: true,
        seconds: 1200,
      });
    }
  });

  const effort = (
    band: Effort["band"],
    at: number | null,
    s = 1500,
  ): Effort => ({
    band,
    seconds: at ?? s,
    decoupledAt: at,
    held: at === null,
  });
  const ride = (day: number, efforts: Effort[]) => ({
    startedAt: new Date(2030, 0, day, 8).getTime(),
    efforts,
  });

  it("1279-S2 each band limit is the median, fewer than three efforts is no limit", () => {
    const rides = [
      ride(
        10,
        [600, 720, 900].map((n) => effort("Z4", n)),
      ),
      ride(
        11,
        [180, 240, 300, 360].map((n) => effort("Z5", n)),
      ),
      ride(12, [effort("Z6", 200), effort("Z6", 300)]),
    ];
    expect(bandLimits(rides, "2030-01-20")).toEqual([
      { band: "Z4", seconds: 720 },
      { band: "Z5", seconds: 270 },
      { band: "Z6", seconds: null },
    ]);
  });

  it("1279-S5 efforts need 3 unbroken minutes of power and heart rate in Z4 to Z6", () => {
    const efforts = findEfforts(
      build([
        { seconds: 150, pct: 100 },
        { seconds: 240, pct: 100 },
        { seconds: 60, pct: 60 },
        { seconds: 300, pct: 112, noHrAt: 150 },
        { seconds: 360, pct: 112 },
        { seconds: 240, pct: 160 },
      ]),
      FTP,
    );
    expect(efforts.map((e) => [e.band, e.seconds])).toEqual([
      ["Z4", 240],
      ["Z5", 360],
    ]);
    const noHr = build([{ seconds: 400, pct: 100 }]).map((s) => ({
      ...s,
      heartRate: null,
    }));
    expect(findEfforts(noHr, FTP)).toEqual([]);
    const noPower = build([{ seconds: 400, pct: 100 }]).map((s) => ({
      ...s,
      power: null,
    }));
    expect(findEfforts(noPower, FTP)).toEqual([]);
  });

  it("1279-S6 a held effort enters the median at its full length", () => {
    const rides = [
      ride(10, [
        effort("Z4", 600),
        effort("Z4", 900),
        effort("Z4", null, 1500),
      ]),
    ];
    expect(bandLimits(rides, "2030-01-20")[0]).toEqual({
      band: "Z4",
      seconds: 900,
    });
  });

  it("1279-S7 an indoor Ride uses its own FTP, an outdoor one the current FTP", async () => {
    const files = memoryRideFileStore();
    let now = 1_700_000_000_000;
    const turbo = simulatedTurbo();
    const started = Ride.start({
      name: "Hard",
      text: "Hard\n-4m 108%",
      ftp: 250,
      turbo,
      heartRateStrap: simulatedHeartRateStrap(140),
      clock: { now: () => now },
      file: files.file("R"),
      id: "R",
    });
    if (!started.ok) throw new Error(started.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 250; i++) {
      now += 1000;
      started.ride.tick();
    }
    started.ride.finish();
    const indoor = rideEfforts("R", await files.read("R"), 220);
    expect(indoor.map((e) => e.band)).toEqual(["Z4"]);

    const samples = Array.from({ length: 240 }, (_, i) => ({
      ts: 1_700_000_000_000 + i * 1000,
      power: 270,
      heartRate: 150,
      cadence: null,
      speed: null,
      distance: null,
    }));
    const outdoor = {
      identity: "x",
      startedAt: 1_700_000_000_000,
      samples,
      summary: {},
      load: {},
    };
    const lines = [
      JSON.stringify({ type: "outdoor-ride", ts: 1, ride: outdoor }),
    ];
    expect(rideEfforts("outdoor:x", lines, 220).map((e) => e.band)).toEqual([
      "Z5",
    ]);
  });

  it("1279-S8 only the 42 days ending today count", () => {
    const at = (back: number, seconds: number) => ({
      startedAt: new Date(2030, 0, 30 - back, 8).getTime(),
      efforts: [effort("Z4", seconds)],
    });
    const z4 = (r: ReturnType<typeof at>[]) => bandLimits(r, "2030-01-30")[0];
    expect(z4([at(0, 600), at(41, 700)])).toEqual({
      band: "Z4",
      seconds: null,
    });
    expect(z4([at(0, 600), at(41, 700), at(1, 800), at(42, 9000)])).toEqual({
      band: "Z4",
      seconds: 700,
    });
  });
});
