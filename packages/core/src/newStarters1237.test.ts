import { describe, expect, it } from "vitest";
import {
  parseWorkout,
  planWorkout,
  STARTER_TYPES,
  STARTER_WORKOUTS,
} from "./index.js";

const NEW: readonly (readonly [string, string, number, number])[] = [
  ["Recovery with Spin-ups", "Z1", 2400, 55],
  ["Tempo 3x15", "Z3", 4500, 83],
  ["Tempo with Surges", "Z3", 3300, 130],
  ["Sweet Spot Progression", "SS", 4500, 94],
  ["Threshold 4x8", "Z4", 3540, 100],
  ["VO2max 4x8", "Z5", 3780, 108],
  ["Fast-Start 4x4", "Z5", 2400, 150],
  ["45-Second Repeats", "Z6", 2970, 130],
  ["Torque 30s", "Z6", 2250, 150],
  ["Leg Speed Spin-ups", "Z7", 2420, 150],
  ["Big-Gear Jumps", "Z7", 2388, 200],
  ["Power Profile Test: Short", "Z6", 2830, 200],
];
const named = (n: string) => {
  const w = STARTER_WORKOUTS.find((x) => x.name === n);
  if (!w) throw new Error(`missing ${n}`);
  return w;
};
const steps = (n: string) => {
  const p = parseWorkout(named(n).text);
  if (!p.ok) throw new Error(n);
  return planWorkout(p.workout, 100);
};
const main = (n: string) => {
  const t = named(n).text;
  return t.slice(t.indexOf("\n\n") + 2, t.lastIndexOf("Cool-down"));
};

describe("1237 new Starter Workouts", () => {
  it("1237-S1 the 12 new Starters exist with their types", () => {
    for (const [n, t] of NEW) {
      expect(STARTER_WORKOUTS.find((w) => w.name === n)?.type, n).toBe(t);
      expect(STARTER_TYPES[n], n).toBe(t);
    }
  });
  it("1237-S2 length and peak at FTP 100", () => {
    const actual = NEW.map(([n]) => {
      const plan = steps(n);
      return [
        n,
        plan.durationSeconds,
        Math.round(Math.max(...(plan.watts ?? []))),
      ];
    });
    expect(actual).toEqual(NEW.map(([n, , d, w]) => [n, d, w]));
  });
  it("1237-S3 Recovery with Spin-ups", () => {
    const t = named("Recovery with Spin-ups").text;
    expect(t.startsWith("Warm-up\n-5m ramp 40-50%")).toBe(true);
    expect(t.endsWith("Cool-down\n-5m ramp 50-35%\n\n")).toBe(true);
    const lines = main("Recovery with Spin-ups")
      .split("\n")
      .filter((l) => l.startsWith("-"));
    expect(lines.filter((l) => l === "-10s 55%")).toHaveLength(4);
    expect(
      lines.filter((l) => l !== "-10s 55%").every((l) => l.endsWith(" 50%")),
    ).toBe(true);
  });
  it("1237-S4 the other 11 use the standard warm-up and cool-down", () => {
    for (const [n] of NEW.slice(1)) {
      const t = named(n).text;
      expect(t.startsWith("Warm-up\n-10m ramp 45-65%"), n).toBe(true);
      expect(t.endsWith("Cool-down\n-5m ramp 60-40%\n\n"), n).toBe(true);
    }
  });
  it("1237-S5 repeat sets", () => {
    const cases: [string, string, string][] = [
      ["Tempo 3x15", "3x\n-15m 83%\n-5m 55%", ""],
      ["Threshold 4x8", "4x\n-8m 100%\n-3m 55%", ""],
      ["VO2max 4x8", "4x\n-8m 108%\n-4m 50%", ""],
      ["45-Second Repeats", "6x\n-45s 130%\n-5m 50%", ""],
      ["Torque 30s", "5x\n-30s 150%\n-4m 50%", ""],
      ["Leg Speed Spin-ups", "8x\n-10s 150%\n-3m 50%", ""],
      ["Big-Gear Jumps", "6x\n-8s 200%\n-4m 50%", ""],
    ];
    for (const [n, body] of cases) expect(main(n), n).toContain(body);
  });
  it("1237-S6 Sweet Spot Progression", () => {
    const l = main("Sweet Spot Progression")
      .split("\n")
      .filter((x) => x.startsWith("-"));
    expect(l).toEqual([
      "-12m 88%",
      "-4m 55%",
      "-12m 90%",
      "-4m 55%",
      "-12m 92%",
      "-4m 55%",
      "-12m 94%",
    ]);
  });
  it("1237-S7 Fast-Start 4x4", () => {
    const m = main("Fast-Start 4x4");
    expect(m.match(/-30s 150%\n-210s 108%/g)).toHaveLength(4);
    expect(m.match(/-3m 50%/g)).toHaveLength(3);
    expect(m).not.toMatch(/\dx\n/);
    const p = parseWorkout(named("Fast-Start 4x4").text);
    if (!p.ok) throw new Error("parse");
    const json = JSON.stringify(p.workout);
    expect(json).not.toContain("Recovery");
  });
  it("1237-S8 Tempo with Surges", () => {
    expect(main("Tempo with Surges")).toContain("8x\n-285s 80%\n-15s 130%");
    const p = parseWorkout(named("Tempo with Surges").text);
    if (!p.ok) throw new Error("parse");
    expect(JSON.stringify(p.workout)).not.toContain("Recovery");
  });
  it("1237-S9 Power Profile Test: Short", () => {
    const l = main("Power Profile Test: Short")
      .split("\n")
      .filter((x) => x.startsWith("-"));
    expect(l).toEqual([
      "-5m 65%",
      "-5s 200%",
      "-3m 50%",
      "-5s 200%",
      "-8m 50%",
      "-1m 150%",
      "-10m 50%",
      "-5m 115%",
    ]);
  });
  it("1237-S10 purposes", () => {
    const p = (n: string) => named(n).purpose;
    for (const [n] of NEW) expect(p(n).length, n).toBeGreaterThan(10);
    expect(new Set(NEW.map(([n]) => p(n))).size).toBe(12);
    expect(p("Torque 30s")).toContain("60–70 rpm");
    expect(p("Leg Speed Spin-ups")).toContain("130");
    expect(p("Big-Gear Jumps")).toContain("50 rpm");
    for (const k of [
      "as hard as possible",
      "5-second",
      "1-minute",
      "5-minute",
      "20-Minute FTP Test",
    ])
      expect(p("Power Profile Test: Short")).toContain(k);
  });
  it("1237-S11 1-Minute Repeats is Z6 and otherwise unchanged", () => {
    expect(STARTER_TYPES["1-Minute Repeats"]).toBe("Z6");
    const w = named("1-Minute Repeats");
    expect(w.type).toBe("Z6");
    expect(w.purpose).toBe("Punch and VO2max.");
    expect(main("1-Minute Repeats")).toContain("10x\n-1m 125%\n-1m 50%");
  });
  it("1237-S12 66 Starters, new ones at positions 50-61", () => {
    expect(STARTER_WORKOUTS).toHaveLength(66);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.id)).size).toBe(66);
    expect(new Set(STARTER_WORKOUTS.map((w) => w.name)).size).toBe(66);
    const names = STARTER_WORKOUTS.map((w) => w.name);
    expect(names[49]).toBe("Taper Tune-Up");
    expect(names.slice(50, 62)).toEqual(NEW.map(([n]) => n));
    expect(names[62]).toBe("LT1 Intervals 3x20");
  });
  it("1237-S13 counts by type", () => {
    const c: Record<string, number> = {};
    for (const w of STARTER_WORKOUTS) c[w.type] = (c[w.type] ?? 0) + 1;
    expect([c.Z5, c.Z6, c.Z7, c.Z1, c.Z3, c.SS, c.Z4]).toEqual([
      11, 8, 6, 2, 5, 6, 16,
    ]);
  });
});
