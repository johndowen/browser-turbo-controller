import { describe, expect, it } from "vitest";
import {
  estimatePlanLoad,
  generateWeekWorkouts,
  type PlanWeek,
  parseWorkout,
} from "./index.js";

const FTP = 250;
const build = (week: number, load = 560): PlanWeek => ({
  week,
  start: "2027-01-04",
  targetLoad: load,
  emphasis: "build",
  retest: false,
  z4plusShare: 0.18,
});
const limits = (z4: number | null) => ({ Z4: z4, Z5: null, Z6: null });
const gen = (
  week: PlanWeek,
  z4 = 720,
  taken: { date: string; load: number }[] = [],
) => generateWeekWorkouts({ week, ftp: FTP, limits: limits(z4), taken });
const total = (ws: { text: string }[]) =>
  ws.reduce((a, w) => a + (estimatePlanLoad(w.text, FTP) ?? 0), 0);
const steps = (text: string) => {
  const p = parseWorkout(text);
  if (!p.ok) throw new Error("parse");
  return p.workout.steps;
};
const z4Minutes = (ws: { text: string }[]) =>
  ws.flatMap((w) =>
    steps(w.text)
      .filter(
        (s) =>
          s.target.kind === "steady" &&
          s.target.value >= 91 &&
          s.target.value < 106,
      )
      .map((s) => s.durationSeconds / 60),
  );

describe("1282", () => {
  it("1282-S1 week 1 meets load, Z4 length, share and parses", () => {
    const ws = gen(build(1));
    expect(ws.length).toBeGreaterThan(0);
    const t = total(ws);
    expect(t).toBeGreaterThanOrEqual(504);
    expect(t).toBeLessThanOrEqual(616);
    expect(new Set(z4Minutes(ws))).toEqual(new Set([12]));
    let hard = 0;
    let all = 0;
    for (const w of ws)
      for (const s of steps(w.text)) {
        expect(parseWorkout(w.text).ok).toBe(true);
        const v = s.target.kind === "steady" ? s.target.value : 0;
        all += s.durationSeconds;
        if (v >= 91) hard += s.durationSeconds;
        if (v >= 91) expect(v).toBeGreaterThanOrEqual(95);
      }
    expect(hard / all).toBeGreaterThanOrEqual(0.13);
    expect(hard / all).toBeLessThanOrEqual(0.23);
  });
  it("1282-S2 Z4 grows 10% a build week", () => {
    expect(new Set(z4Minutes(gen(build(2))))).toEqual(new Set([13]));
    expect(new Set(z4Minutes(gen(build(3))))).toEqual(new Set([15]));
  });
  it("1282-S3 the second block restarts from the re-measured limit", () => {
    expect(new Set(z4Minutes(gen(build(5), 900)))).toEqual(new Set([15]));
  });
  it("1282-S4 names carry the zone name and reps x minutes", () => {
    const ws = gen(build(1));
    const hard = ws.filter((w) => z4Minutes([w]).length > 0);
    expect(hard.length).toBeGreaterThan(0);
    for (const w of hard) {
      expect(w.name).toContain("Threshold");
      const reps = steps(w.text).filter(
        (s) => s.durationSeconds === 720,
      ).length;
      expect(w.name).toContain(`${reps}x12`);
    }
    for (const w of ws.filter((x) => !hard.includes(x)))
      expect(w.name).toContain("Endurance");
  });
  it("1282-S5 a recovery week stays easy and leaves the last day", () => {
    const wk: PlanWeek = {
      ...build(4, 300),
      emphasis: "recovery with retest",
      retest: true,
    };
    const ws = gen(wk);
    expect(ws.length).toBeGreaterThan(0);
    for (const w of ws) {
      expect(w.date).not.toBe("2027-01-10");
      for (const s of steps(w.text))
        expect(s.target.kind === "steady" && s.target.value < 76).toBe(true);
    }
    expect(total(ws)).toBeGreaterThanOrEqual(270);
    expect(total(ws)).toBeLessThanOrEqual(330);
  });
  it("1282-S6 the Riders own Planned Workout is kept and counted", () => {
    const ws = gen(build(1), 720, [{ date: "2027-01-06", load: 100 }]);
    expect(ws.some((w) => w.date === "2027-01-06")).toBe(false);
    const t = total(ws) + 100;
    expect(t).toBeGreaterThanOrEqual(504);
    expect(t).toBeLessThanOrEqual(616);
  });
});
