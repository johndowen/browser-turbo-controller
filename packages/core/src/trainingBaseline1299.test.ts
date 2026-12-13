import { describe, expect, it } from "vitest";
import { type RideSummary, trainingBaseline } from "./index.js";

const TODAY = "2026-12-16";
const at = (d: string, h = 10, m = 0) =>
  new Date(`${d}T00:00:00`).setHours(h, m, 0, 0);
const summary = (id: string, startedAt: number, load: number | null) =>
  ({
    id,
    name: id,
    startedAt,
    durationSeconds: 60,
    load,
    plannedLoad: null,
    loadSource: "power",
    outdoor: false,
    averagePower: null,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  }) satisfies RideSummary;
const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error("missing");
  return v;
};
const file = (
  id: string,
  startedAt: number,
  segs: [number, number | null][],
  gapAfter?: number,
) => {
  const samples: unknown[] = [];
  let ts = startedAt;
  segs.forEach(([n, power], k) => {
    for (let i = 0; i < n; i++) {
      samples.push({
        ts,
        power,
        heartRate: null,
        cadence: null,
        speed: null,
        distance: null,
      });
      ts += 1000;
    }
    if (k === gapAfter) ts += 5000;
  });
  return [
    JSON.stringify({
      type: "outdoor-ride",
      ts: 1,
      ride: { identity: id, startedAt, samples, summary: {}, load: {} },
    }),
  ];
};
const main: [number, number][] = [
  [60, 100],
  [60, 140],
  [60, 170],
  [60, 200],
  [60, 220],
  [30, 260],
  [10, 400],
];
const monday = at("2026-12-14");
const base = (id: string, start: number, segs: [number, number | null][]) => ({
  summary: summary(`outdoor:${id}`, start, 25),
  lines: file(`${id}`, start, segs),
});
const one = (segs: [number, number | null][], ftp: number | null = 200) =>
  trainingBaseline({
    rides: [base("a", monday, segs)],
    ftp,
    today: TODAY,
  });

describe("1299 training baseline", () => {
  it("1299-S1 six weeks of load and exact seconds per zone and band", () => {
    const b = one(main);
    expect(b.weeks.map((w) => w.start)).toEqual([
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    const w = must(b.weeks[5]);
    expect(w.load).toBe(25);
    expect(w.zones).toEqual([60, 60, 60, 60, 60, 30, 10]);
    expect(w.bands).toEqual({ z1z2: 120, z3: 60, z4plus: 160 });
    for (const o of b.weeks.slice(0, 5)) {
      expect(o.load).toBe(0);
      expect(o.zones).toEqual([0, 0, 0, 0, 0, 0, 0]);
    }
    expect(b.total.load).toBe(25);
    expect(b.total.zones).toEqual(w.zones);
  });

  it("1299-S2 a gap adds nothing and every sample counts 1 second", () => {
    const b = trainingBaseline({
      rides: [
        {
          summary: summary("outdoor:g", monday, 0),
          lines: file(
            "g",
            monday,
            [
              [10, 150],
              [10, 150],
            ],
            0,
          ),
        },
      ],
      ftp: 200,
      today: TODAY,
    });
    expect(must(b.weeks[5]).zones).toEqual([0, 20, 0, 0, 0, 0, 0]);
  });

  it("1299-S3 zero power is Z1 and each boundary falls where zoneOf puts it", () => {
    const b = one([
      [30, 0],
      [1, 112],
      [1, 152],
      [1, 182],
      [1, 212],
      [1, 242],
      [1, 302],
    ]);
    expect(must(b.weeks[5]).zones).toEqual([30, 1, 1, 1, 1, 1, 1]);
  });

  it("1299-S4 null load counts 0 and a Ride with no power is counted apart", () => {
    const rides = [
      {
        summary: summary("outdoor:n", monday, 40),
        lines: file("n", monday, [[20, null]]),
      },
      {
        summary: summary("outdoor:e", monday, 30),
        lines: file("e", monday, []),
      },
      {
        summary: summary("outdoor:i", monday, null),
        lines: file("i", monday, [[60, 200]]),
      },
    ];
    const w = must(
      trainingBaseline({ rides, ftp: 200, today: TODAY }).weeks[5],
    );
    expect(w.load).toBe(70);
    expect(w.noPower).toBe(2);
    expect(w.zones).toEqual([0, 0, 0, 60, 0, 0, 0]);
  });

  it("1299-S5 with no FTP the load stays and no zone times are given", () => {
    const b = one(main, null);
    expect(b.hasFtp).toBe(false);
    expect(must(b.weeks[5]).load).toBe(25);
    for (const w of [...b.weeks, b.total]) {
      expect(w.zones).toBeUndefined();
      expect(w.bands).toBeUndefined();
    }
  });

  it("1299-S6 a Ride counts in the week of its start; older ones count nowhere", () => {
    const b = trainingBaseline({
      rides: [
        {
          summary: summary("outdoor:s", at("2026-12-13", 23, 50), 10),
          lines: file("s", at("2026-12-13", 23, 50), [[1200, 100]]),
        },
        {
          summary: summary("outdoor:o", at("2026-11-08", 12), 99),
          lines: file("o", at("2026-11-08", 12), [[10, 100]]),
        },
      ],
      ftp: 200,
      today: TODAY,
    });
    expect(must(b.weeks[4]).load).toBe(10);
    expect(must(b.weeks[4]).zones?.[0]).toBe(1200);
    expect(b.total.load).toBe(10);
  });
});
