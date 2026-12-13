import { describe, expect, it } from "vitest";
import {
  estimatePlanLoad,
  ftpTestWorkoutText,
  generateWeekWorkouts,
  type PlanWeek,
  parseWorkout,
  STANDARD_INTERVAL_SECONDS,
} from "./index.js";

const FTP = 250;
const week = (over: Partial<PlanWeek>): PlanWeek => ({
  week: 1,
  start: "2026-12-14",
  targetLoad: 560,
  emphasis: "build",
  retest: false,
  z4plusShare: 0.05,
  ...over,
});
const limits = (z4: number | null, z5: number | null = null) => [
  { band: "Z4" as const, seconds: z4 },
  { band: "Z5" as const, seconds: z5 },
  { band: "Z6" as const, seconds: null },
];
const gen = (w: PlanWeek, l = limits(720)) =>
  generateWeekWorkouts({ week: w, ftp: FTP, limits: l, testMinutes: 8 });
const steps = (text: string) =>
  text.split("\n").map((l) => ({
    minutes: Number(/^-(\d+)m/.exec(l)?.[1]),
    percent: Number(/(\d+)%/.exec(l)?.[1]),
  }));
const sum = (ws: { text: string }[]) =>
  ws.reduce((t, w) => t + (estimatePlanLoad(w.text, FTP) ?? 0), 0);
const z4Steps = (ws: { text: string }[]) =>
  ws
    .flatMap((w) => steps(w.text))
    .filter((s) => s.percent >= 91 && s.percent <= 105);

describe("1324 week workouts", () => {
  it("1324-S1 a build week meets its load with 12-minute Z4 intervals", () => {
    const ws = gen(week({}));
    expect(ws.length).toBeGreaterThan(0);
    for (const w of ws) expect(parseWorkout(w.text, null).ok).toBe(true);
    expect(sum(ws)).toBeGreaterThanOrEqual(504);
    expect(sum(ws)).toBeLessThanOrEqual(616);
    const z4 = z4Steps(ws);
    expect(z4.length).toBeGreaterThan(0);
    for (const s of z4) expect(s.minutes).toBe(12);
    expect(ws.map((w) => w.name)).toContain("Threshold 3x12 at your limit");
  });

  it("1324-S2 week 2 of the block grows the Z4 interval to 13 minutes", () => {
    const z4 = z4Steps(gen(week({ week: 2, start: "2026-12-21" })));
    expect(z4.length).toBeGreaterThan(0);
    for (const s of z4) expect(s.minutes).toBe(13);
  });

  it("1324-S3 without limits the standard length is used and load holds", () => {
    const ws = gen(week({}), limits(null));
    const z4 = z4Steps(ws);
    expect(z4.length).toBeGreaterThan(0);
    for (const s of z4)
      expect(s.minutes).toBe(STANDARD_INTERVAL_SECONDS.Z4 / 60);
    expect(sum(ws)).toBeGreaterThanOrEqual(504);
    expect(sum(ws)).toBeLessThanOrEqual(616);
  });

  it("1324-S4 at least the Z4 share of planned time is hard", () => {
    const ws = gen(week({ z4plusShare: 0.12 }));
    const all = ws.flatMap((w) => steps(w.text));
    const total = all.reduce((t, s) => t + s.minutes, 0);
    const hard = all
      .filter((s) => s.percent >= 91)
      .reduce((t, s) => t + s.minutes, 0);
    expect(hard).toBeGreaterThanOrEqual(0.12 * total);
  });

  it("1324-S5 a retest recovery week has one test on its last day", () => {
    const ws = gen(
      week({ emphasis: "recovery with retest", retest: true, targetLoad: 300 }),
    );
    const tests = ws.filter((w) => w.name === "8-Minute FTP Test");
    expect(tests).toHaveLength(1);
    expect(tests[0]?.date).toBe("2026-12-20");
    expect(tests[0]?.text).toBe(ftpTestWorkoutText(8));
    for (const w of ws.filter((x) => x !== tests[0]))
      for (const s of steps(w.text)) expect(s.percent).toBeLessThan(76);
  });
});
