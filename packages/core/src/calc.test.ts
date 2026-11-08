// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noAssignInExpressions: existing compact style; rewriting risks behaviour change, separate cleanup
// Calculation reference tests lifted from the prototype (prototypes/calc.test.js).
// They pin the shared calculation module against independent brute-force
// implementations and analytically known values. Workouts are expressed here as
// per-second power series; the notation-driven cases arrive with the parser.
import { describe, expect, it } from "vitest";
import { calculate, ZONES, zoneOf } from "./index.js";

const FTP = 250;

const steady = (watts: number, seconds: number): number[] =>
  Array.from({ length: seconds }, () => watts);

// Mid-second sampling of a linear ramp, as the planned timeline will produce.
const ramp = (from: number, to: number, seconds: number): number[] =>
  Array.from(
    { length: seconds },
    (_, s) => from + ((to - from) * (s + 0.5)) / seconds,
  );

// Brute force from the definition: 30 s SMA from sample 30 onward, ^4, mean, ^0.25.
function referenceNormalizedPower(w: number[]): number {
  const rolling: number[] = [];
  for (let i = 29; i < w.length; i++) {
    let sum = 0;
    for (let k = i - 29; k <= i; k++) sum += w[k]!;
    rolling.push(sum / 30);
  }
  return (rolling.reduce((a, x) => a + x ** 4, 0) / rolling.length) ** 0.25;
}

// Coggan TSS: (seconds x NP x IF) / (FTP x 3600) x 100.
const referenceLoad = (seconds: number, np: number, ftp: number): number =>
  ((seconds * np * (np / ftp)) / (ftp * 3600)) * 100;

const stats = (w: number[], ftp = FTP) => {
  const result = calculate(w, ftp);
  if (!result) throw new Error("expected stats for a non-empty series");
  return result;
};

describe("analytic anchors", () => {
  it("1 h at 100% FTP is Load 100", () => {
    expect(stats(steady(250, 3600)).load).toBeCloseTo(100, 9);
  });

  it("1 h at 50% FTP is Load 25", () => {
    expect(stats(steady(125, 3600)).load).toBeCloseTo(25, 9);
  });

  it("2 h at 100% FTP is Load 200", () => {
    expect(stats(steady(250, 7200)).load).toBeCloseTo(200, 9);
  });

  it("constant power gives Normalized power equal to average and Variability 1", () => {
    const s = stats(steady(200, 1800));
    expect(s.normalizedPower).toBeCloseTo(s.averagePower, 9);
    expect(s.variability).toBeCloseTo(1, 9);
  });

  it("reports duration as the number of one-second samples", () => {
    expect(stats(steady(200, 4380)).durationSeconds).toBe(4380);
  });
});

describe("50% then 100% for an hour each", () => {
  const w = [...steady(125, 3600), ...steady(250, 3600)];
  const s = stats(w);

  it("matches the brute-force reference exactly", () => {
    expect(s.load).toBeCloseTo(
      referenceLoad(w.length, referenceNormalizedPower(w), FTP),
      9,
    );
  });

  it("is within 0.15 of the idealised 145.77, not the naive 125", () => {
    expect(Math.abs(s.load - 145.77)).toBeLessThanOrEqual(0.15);
  });

  it("shows 145 as a whole number only if Load is truncated (display rule unverified)", () => {
    expect(Math.floor(s.load)).toBe(145);
  });

  it("has an IF of about 0.853", () => {
    expect(Math.abs(s.intensityFactor - 0.8537)).toBeLessThanOrEqual(0.001);
  });
});

describe("against brute force on messy series (random, spikes, zeros)", () => {
  let seed = 12345;
  const rnd = () =>
    (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;

  for (const n of [30, 31, 90, 600, 5000]) {
    const w = Array.from({ length: n }, () => Math.round(rnd() * 400));
    w[10] = 0;
    w[11] = 0;
    w[12] = 900;

    it(`Normalized power and Load match for n=${n}`, () => {
      const s = stats(w);
      const np = referenceNormalizedPower(w);
      expect(s.normalizedPower).toBeCloseTo(np, 6);
      expect(s.load).toBeCloseTo(referenceLoad(n, np, FTP), 6);
    });
  }
});

describe("Work", () => {
  it("ramp 100-200 W for 10 min is 90 kJ", () => {
    expect(stats(ramp(100, 200, 600)).workKj).toBeCloseTo(90, 6);
  });

  it("ramp 50-100% of FTP 250 for 10 min is 112.5 kJ", () => {
    expect(stats(ramp(125, 250, 600)).workKj).toBeCloseTo(112.5, 6);
  });

  it("a ramp's average power is the mean of its ends", () => {
    expect(
      stats(ramp(0.3 * 280, 0.9 * 280, 600), 280).averagePower,
    ).toBeCloseTo(0.6 * 280, 6);
  });

  it("10 min at 110% is 15 kJ above FTP", () => {
    expect(stats(steady(275, 600)).workAboveFtpKj).toBeCloseTo(15, 9);
  });

  it("nothing above FTP is 0 kJ above FTP", () => {
    expect(stats(steady(225, 600)).workAboveFtpKj).toBe(0);
  });
});

describe("Zones", () => {
  it("uses the 7-zone Coggan boundaries", () => {
    expect(
      [55, 56, 75, 76, 90, 91, 105, 106, 120, 121, 150, 151].map(zoneOf),
    ).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  });

  it("has seven Zones, each with its own colour", () => {
    expect(ZONES).toHaveLength(7);
    expect(new Set(ZONES.map((z) => z.colour)).size).toBe(7);
  });

  it("counts seconds in each Zone", () => {
    const s = stats([
      ...steady(125, 10),
      ...steady(250, 20),
      ...steady(400, 5),
    ]);
    expect(s.zoneSeconds).toEqual([10, 0, 0, 20, 0, 0, 5]);
  });
});

describe("intervals.icu screenshot (reconstructed Workout, consistency check only)", () => {
  const ftp = 275;
  const pct = (p: number) => (p * ftp) / 100;
  const w = [
    ...ramp(pct(30), pct(90), 600),
    ...steady(pct(68), 120),
    ...[98, 99, 100, 101, 101].flatMap((p) => [
      ...steady(pct(p), 480),
      ...steady(pct(55), 240),
    ]),
    ...ramp(pct(55), pct(30), 60),
  ];
  const s = stats(w, ftp);

  it("matches duration, NP, average, Load and Work", () => {
    expect(s.durationSeconds).toBe(4380);
    expect(Math.abs(s.normalizedPower - 242)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.averagePower - 220)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.load - 94)).toBeLessThanOrEqual(1);
    expect(Math.abs(s.workKj - 963)).toBeLessThanOrEqual(8);
  });
});

describe("edges", () => {
  it("under 30 s Normalized power falls back to average power", () => {
    expect(stats(steady(250, 20)).normalizedPower).toBeCloseTo(250, 9);
  });

  it("an empty series has no stats", () => {
    expect(calculate([], FTP)).toBeNull();
  });
});
