import { describe, expect, it } from "vitest";
import { fitnessSeries } from "./fitness.js";
import type { BaselineWeek, TrainingBaseline } from "./trainingBaseline.js";
import {
  buildOutline,
  checkFtpGoal,
  planBaselineLoad,
  planZ4Share,
} from "./trainingPlan.js";

const today = "2026-12-09";
const week = (load: number, z4 = 0, all = 0): BaselineWeek => ({
  start: "x",
  load,
  noPower: 0,
  notAvailable: 0,
  zones: [all - z4, 0, 0, z4, 0, 0, 0],
  bands: { z1z2: all - z4, z3: 0, z4plus: z4 },
});
const baselineOf = (loads: number[]): TrainingBaseline => ({
  hasFtp: true,
  weeks: [week(0), ...loads.map((l) => week(l)), week(100)].slice(-6),
  total: week(0),
});
const at = (a: readonly number[], i: number) => a[i] ?? 0;
const steady = (weekly: number) => weekly / 7;
const build = (weeks: number, base = 500, fit = steady(500), z4 = 0.16) =>
  buildOutline({ baselineLoad: base, fitness: fit, z4Share: z4, weeks, today });
const ratio = (a: number, b: number) => a / b;

describe("1281 training plan", () => {
  it("1281-S1 the baseline is the average of the 4 complete weeks", () => {
    expect(planBaselineLoad(baselineOf([480, 500, 510, 510]))).toBe(500);
  });

  it("1281-S2 an 8-week outline builds, recovers and retests", () => {
    const o = build(8);
    expect(o).toHaveLength(8);
    const t = o.map((w) => w.targetLoad);
    const inRange = (r: number) => {
      expect(r).toBeGreaterThanOrEqual(1.05);
      expect(r).toBeLessThanOrEqual(1.07);
    };
    inRange(ratio(at(t, 0), 500));
    inRange(ratio(at(t, 1), at(t, 0)));
    inRange(ratio(at(t, 2), at(t, 1)));
    expect(ratio(at(t, 3), at(t, 2))).toBeGreaterThanOrEqual(0.55);
    expect(ratio(at(t, 3), at(t, 2))).toBeLessThanOrEqual(0.65);
    inRange(ratio(at(t, 4), at(t, 2)));
    inRange(ratio(at(t, 5), at(t, 4)));
    inRange(ratio(at(t, 6), at(t, 5)));
    expect(ratio(at(t, 7), at(t, 6))).toBeGreaterThanOrEqual(0.55);
    expect(ratio(at(t, 7), at(t, 6))).toBeLessThanOrEqual(0.65);
    expect(o[3]?.emphasis).toBe("recovery with retest");
    expect(o[7]?.emphasis).toBe("recovery with retest");
    expect(o[0]?.start).toBe("2026-12-14");
  });

  it("1281-S3 Fitness never rises more than 5 a week", () => {
    const o = build(8, 700, 45);
    const loads: Record<string, number> = {};
    for (const w of o)
      for (let d = 0; d < 7; d++) {
        const dt = new Date(2026, 11, 14 + (w.week - 1) * 7 + d);
        loads[
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`
        ] = w.targetLoad / 7;
      }
    const s = fitnessSeries({
      loads,
      start: { date: today, fitness: 45, fatigue: 45 },
      finalDay: "2027-02-07",
    });
    let prev = 45;
    for (let i = 0; i < 8; i++) {
      const dt = new Date(2026, 11, 20 + i * 7);
      const day = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const f = s.find((d) => d.date === day)?.fitness ?? Number.NaN;
      if (f - prev > 5.0001) throw new Error(`week ${i + 1} rose ${f - prev}`);
      prev = f;
    }
    expect(o[0]?.targetLoad ?? 0).toBeLessThan(700 * 1.05);
    expect(o[1]?.targetLoad ?? 0).toBeLessThan(
      (o[0]?.targetLoad ?? 0) * 1.05 + 1,
    );
  });

  it("1281-S4 6- and 10-week layouts end in a retest", () => {
    const names = (n: number) =>
      build(n)
        .map((w) => (w.emphasis === "build" ? "B" : "R"))
        .join("");
    expect(names(6)).toBe("BBBRBR");
    expect(names(10)).toBe("BBBRBBBRBR");
    expect(build(6).at(-1)?.retest).toBe(true);
    expect(build(10).at(-1)?.retest).toBe(true);
  });

  it("1281-S5 lengths 4 to 16 are accepted, 3 and 17 are not", () => {
    const c = (weeks: number) =>
      checkFtpGoal({
        currentFtp: 276,
        targetFtp: 290,
        weeks,
        baselineLoad: 500,
      });
    expect(c(3)).toEqual({
      ok: false,
      message: expect.stringContaining("4 to 16 weeks"),
    });
    expect(c(17).ok).toBe(false);
    expect(c(4).ok).toBe(true);
    expect(c(16).ok).toBe(true);
  });

  it("1281-S6 each build week targets a larger Z4+ share", () => {
    const base = baselineOf([500, 500, 500, 500]);
    const share = planZ4Share({
      ...base,
      weeks: [week(0), ...[1, 2, 3, 4].map(() => week(500, 16, 100)), week(0)],
    });
    expect(share).toBeCloseTo(0.16);
    const z = build(8).map((w) => w.z4plusShare);
    expect(at(z, 0)).toBeGreaterThan(0.16);
    expect(at(z, 1)).toBeGreaterThan(at(z, 0));
    expect(at(z, 2)).toBeGreaterThan(at(z, 1));
    expect(at(z, 3)).toBeLessThan(at(z, 2));
    expect(at(z, 4)).toBeGreaterThan(at(z, 2));
    expect(at(z, 7)).toBeLessThan(at(z, 6));
  });

  it("1281-S7 no FTP means no goal", () => {
    const r = checkFtpGoal({
      currentFtp: null,
      targetFtp: 290,
      weeks: 8,
      baselineLoad: 500,
    });
    expect(r).toEqual({
      ok: false,
      message: expect.stringContaining("FTP first"),
    });
  });

  it("1281-S8 the target must be above the current FTP", () => {
    for (const t of [276, 250]) {
      const r = checkFtpGoal({
        currentFtp: 276,
        targetFtp: t,
        weeks: 8,
        baselineLoad: 500,
      });
      expect(r).toEqual({
        ok: false,
        message: expect.stringContaining("above the current FTP"),
      });
    }
  });

  it("1281-S9 no recent load means no outline", () => {
    const r = checkFtpGoal({
      currentFtp: 276,
      targetFtp: 290,
      weeks: 8,
      baselineLoad: 0,
    });
    expect(r).toEqual({
      ok: false,
      message: expect.stringContaining("recent riding"),
    });
  });
});
