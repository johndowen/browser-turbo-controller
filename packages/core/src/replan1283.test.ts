import { describe, expect, it } from "vitest";
import { fitnessSeries } from "./fitness.js";
import { type PlanWeek, rebuildOutline } from "./trainingPlan.js";

const week = (
  n: number,
  load: number,
  recovery = false,
  start = [
    "2030-01-14",
    "2030-01-21",
    "2030-01-28",
    "2030-02-04",
    "2030-02-11",
  ][n - 1] ?? "",
): PlanWeek => ({
  week: n,
  start,
  targetLoad: load,
  emphasis: recovery ? "recovery with retest" : "build",
  retest: recovery,
  z4plusShare: 0.05,
});
const outline = (first: number): PlanWeek[] => [
  week(1, first),
  week(2, first * 1.06),
  week(3, first * 1.12),
  week(4, first * 0.7, true),
  week(5, first * 1.2),
];

describe("1283 the plan rebuilds from what the Rider rode", () => {
  it("1283-S1 a week under plan sets the next week at 6% above what was ridden", () => {
    const o = outline(560);
    const r = rebuildOutline({
      outline: o,
      endedWeek: 1,
      actualLoad: 420,
      fitness: 100,
      form: 0,
    });
    const w2 = r.outline.find((w) => w.week === 2);
    expect(w2?.targetLoad).toBeGreaterThanOrEqual(441);
    expect(w2?.targetLoad).toBeLessThanOrEqual(449.4);
    expect(r.outline[0]).toEqual(o[0]);
    expect(w2?.note).toContain("Week 1 came in under plan (420 of 560)");
  });

  it("1283-S2 a week over plan with Form in High risk makes the next week a recovery week", () => {
    const r = rebuildOutline({
      outline: outline(500),
      endedWeek: 1,
      actualLoad: 600,
      fitness: 100,
      form: -35,
    });
    const w2 = r.outline.find((w) => w.week === 2);
    expect(w2?.emphasis).toBe("recovery");
    expect(w2?.retest).toBe(false);
    expect(w2?.targetLoad).toBeCloseTo(360, 5);
    expect(w2?.note).toContain("over plan");
    expect(w2?.note).toContain("High risk");
    expect(w2?.note).toContain("recovery week");
  });

  it("1283-S5 the Fitness ramp limit holds the next week below a 6% rise", () => {
    const fitness = 40;
    const r = rebuildOutline({
      outline: outline(300),
      endedWeek: 1,
      actualLoad: 700,
      fitness,
      form: 0,
    });
    const w2 = r.outline.find((w) => w.week === 2);
    const target = w2?.targetLoad ?? 0;
    expect(target).toBeLessThan(700 * 1.06);
    const loads: Record<string, number> = {};
    for (let d = 0; d < 7; d++) loads[`2030-01-${21 + d}`] = target / 7;
    const end = fitnessSeries({
      loads,
      start: { date: "2030-01-21", fitness, fatigue: fitness },
      finalDay: "2030-01-27",
    }).at(-1);
    expect((end?.fitness ?? 99) - fitness).toBeLessThanOrEqual(5.0001);
  });

  it("1283-S6 a recovery with retest week stays one at 60% of what was ridden", () => {
    const r = rebuildOutline({
      outline: outline(500),
      endedWeek: 3,
      actualLoad: 500,
      fitness: 100,
      form: 0,
    });
    const w4 = r.outline.find((w) => w.week === 4);
    expect(w4?.emphasis).toBe("recovery with retest");
    expect(w4?.retest).toBe(true);
    expect(w4?.targetLoad).toBeCloseTo(300, 5);
  });
});
