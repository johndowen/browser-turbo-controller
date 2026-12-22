// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  dailyLoads,
  dayReadout,
  fitnessSeries,
  fitnessWindow,
  forecastWindow,
  formZone,
  localDay,
  type RideSummary,
  stepDay,
} from "./index.js";

const kf = Math.exp(-1 / 42);
const kt = Math.exp(-1 / 7);
const ride = (startedAt: number, load: number | null): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id: String(startedAt),
  name: "r",
  startedAt,
  durationSeconds: 3600,
  load,
  plannedLoad: null,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const at = (y: number, m: number, d: number, h = 8, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe("fitnessSeries", () => {
  it("is empty with no data", () => {
    expect(fitnessSeries({ loads: new Map(), finalDay: "2026-11-07" })).toEqual(
      [],
    );
    expect(fitnessSeries({ loads: {}, finalDay: "2026-11-07" })).toEqual([]);
  });

  it("starts from zero on the first day, whose Form is zero, with end-of-day values", () => {
    const [d] = fitnessSeries({
      loads: { "2026-11-01": 100 },
      finalDay: "2026-11-01",
    });
    expect(d).toEqual({
      date: "2026-11-01",
      load: 100,
      fitness: 100 * (1 - kf),
      fatigue: 100 * (1 - kt),
      form: 0,
    });
  });

  it("gives Form from the previous day's Fitness minus Fatigue, and decays on rest days", () => {
    const s = fitnessSeries({
      loads: { "2026-11-01": 100 },
      finalDay: "2026-11-03",
    });
    expect(s.map((d) => d.date)).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
    ]);
    expect(s[1]!.form).toBeCloseTo(100 * (1 - kf) - 100 * (1 - kt), 10);
    expect(s[1]!.load).toBe(0);
    expect(s[1]!.fitness).toBeCloseTo(100 * (1 - kf) * kf, 10);
    expect(s[1]!.fatigue).toBeCloseTo(100 * (1 - kt) * kt, 10);
    expect(s[2]!.form).toBeCloseTo(s[1]!.fitness - s[1]!.fatigue, 10);
    expect(s[1]!.form).toBeLessThan(0);
  });

  it("drops Fatigue much faster than Fitness over a rest week", () => {
    const s = fitnessSeries({
      loads: { "2026-11-01": 100 },
      finalDay: "2026-11-08",
    });
    expect(s[7]!.fatigue / s[0]!.fatigue).toBeLessThan(0.4);
    expect(s[7]!.fitness / s[0]!.fitness).toBeGreaterThan(0.8);
  });

  it("turns Form positive after a long enough rest", () => {
    const s = fitnessSeries({
      loads: { "2026-11-01": 100 },
      finalDay: "2026-12-01",
    });
    const last = s[s.length - 1]!;
    expect(last.fatigue).toBeLessThan(last.fitness);
    expect(last.form).toBeGreaterThan(0);
  });

  it("draws from Rides dated before the Starting form, which fill the earlier days", () => {
    const s = fitnessSeries({
      loads: { "2026-10-01": 50, "2026-10-20": 50 },
      start: { date: "2026-11-01", fitness: 40, fatigue: 60 },
      finalDay: "2026-11-05",
    });
    expect(s[0]?.date).toBe("2026-10-01");
    expect(s).toHaveLength(36);
  });

  it("draws from the first Ride when there is no Starting form", () => {
    const s = fitnessSeries({
      loads: { "2026-10-01": 50 },
      finalDay: "2026-11-11",
    });
    expect(s[0]?.date).toBe("2026-10-01");
    expect(s).toHaveLength(42);
  });

  it("begins at the Starting form when its date is on or before the first Ride", () => {
    const s = fitnessSeries({
      loads: { "2026-11-01": 50 },
      start: { date: "2026-11-01", fitness: 40, fatigue: 60 },
      finalDay: "2026-11-02",
    });
    expect(s[0]!.date).toBe("2026-11-01");
    expect(s[0]!.form).toBe(-20);
    expect(s[0]!.fitness).toBeCloseTo(40 * kf + 50 * (1 - kf), 10);
    expect(s[0]!.fatigue).toBeCloseTo(60 * kt + 50 * (1 - kt), 10);
  });

  it("starts from a start date without Load, counting zeros", () => {
    const s = fitnessSeries({
      loads: {},
      start: { date: "2026-11-01", fitness: 10, fatigue: 10 },
      finalDay: "2026-11-02",
    });
    expect(s).toHaveLength(2);
    expect(s[1]!.fitness).toBeCloseTo(10 * kf * kf, 10);
  });

  it("handles a gap longer than 42 days", () => {
    const s = fitnessSeries({
      loads: { "2026-01-01": 100, "2026-03-01": 100 },
      finalDay: "2026-03-01",
    });
    expect(s).toHaveLength(60);
    const before = s[58]!;
    expect(before.fitness).toBeCloseTo(100 * (1 - kf) * kf ** 58, 10);
    expect(s[59]!.fitness).toBeGreaterThan(before.fitness);
    expect(s[59]!.fatigue).toBeCloseTo(100 * (1 - kt), 1);
  });

  it("copes with a very large Load", () => {
    const s = fitnessSeries({
      loads: { "2026-11-01": 1e9 },
      finalDay: "2026-11-02",
    });
    expect(Number.isFinite(s[1]!.fitness)).toBe(true);
    expect(s[0]!.fatigue).toBeCloseTo(1e9 * (1 - kt), 0);
  });

  it("steps over local days across a daylight saving change", () => {
    const s = fitnessSeries({
      loads: { "2026-03-28": 10 },
      finalDay: "2026-04-02",
    });
    expect(s.map((d) => d.date)).toEqual([
      "2026-03-28",
      "2026-03-29",
      "2026-03-30",
      "2026-03-31",
      "2026-04-01",
      "2026-04-02",
    ]);
  });

  it("is empty when the first Load is after the final day", () => {
    expect(
      fitnessSeries({ loads: { "2026-11-05": 10 }, finalDay: "2026-11-01" }),
    ).toEqual([]);
  });
});

describe("dailyLoads", () => {
  it("sums all Rides of a local calendar day and separates days at local midnight", () => {
    const loads = dailyLoads([
      ride(at(2026, 11, 1, 7), 40),
      ride(at(2026, 11, 1, 23, 59), 20),
      ride(at(2026, 11, 2, 0, 1), 30),
      ride(at(2026, 11, 2, 9), null),
    ]);
    expect(Object.fromEntries(loads)).toEqual({
      "2026-11-01": 60,
      "2026-11-02": 30,
    });
    expect(localDay(at(2026, 11, 2, 0, 1))).toBe("2026-11-02");
  });

  it("feeds the series so a Ride finished today shows in today's values", () => {
    const today = localDay(at(2026, 11, 7));
    const s = fitnessSeries({
      loads: dailyLoads([ride(at(2026, 11, 7, 18), 80)]),
      finalDay: today,
    });
    expect(s[s.length - 1]!.fitness).toBeGreaterThan(0);
  });
});

describe("formZone", () => {
  it("names the zone of a Form value", () => {
    expect(formZone(25).name).toBe("Very fresh");
    expect(formZone(20).name).toBe("Very fresh");
    expect(formZone(10).name).toBe("Fresh");
    expect(formZone(0).name).toBe("Grey zone");
    expect(formZone(-10).name).toBe("Grey zone");
    expect(formZone(-20).name).toBe("Optimal");
    expect(formZone(-30).name).toBe("Optimal");
    expect(formZone(-31).name).toBe("High risk");
  });
});

describe("fitnessWindow", () => {
  const series = fitnessSeries({
    loads: { "2024-01-01": 50 },
    finalDay: "2026-11-07",
  });
  it("ends on the last day and spans the range", () => {
    expect(fitnessWindow(series, "6 weeks")).toHaveLength(42);
    const six = fitnessWindow(series, "6 months");
    expect(six[0]!.date).toBe("2026-05-08");
    expect(fitnessWindow(series, "1 year")[0]!.date).toBe("2025-11-08");
    expect(fitnessWindow(series, "all")).toHaveLength(series.length);
    expect(fitnessWindow(series, "6 weeks").at(-1)!.date).toBe("2026-11-07");
  });
  it("returns everything when the history is shorter than the range, and nothing when empty", () => {
    const short = fitnessSeries({
      loads: { "2026-11-01": 50 },
      finalDay: "2026-11-07",
    });
    expect(fitnessWindow(short, "1 year")).toHaveLength(7);
    expect(fitnessWindow([], "all")).toEqual([]);
  });
});

describe("dayReadout and stepDay", () => {
  const series = fitnessSeries({
    loads: { "2026-11-01": 50, "2026-11-03": 80 },
    finalDay: "2026-11-07",
  });
  it("reports the date, Load, Fitness, Fatigue, Form and Form zone from the series itself", () => {
    const r = dayReadout(series, 2)!;
    const d = series[2]!;
    expect(r).toMatchObject({
      date: "2026-11-03",
      load: 80,
      fitness: d.fitness,
      fatigue: d.fatigue,
      form: d.form,
    });
    expect(r.zone).toBe(formZone(d.form).name);
  });
  it("clamps to the drawn days and is undefined when there are none", () => {
    expect(dayReadout(series, 99)!.date).toBe("2026-11-07");
    expect(dayReadout(series, -3)!.date).toBe("2026-11-01");
    expect(dayReadout([], 0)).toBeUndefined();
  });
  it("steps one day at a time and stops at the ends", () => {
    expect(stepDay(7, 3, 1)).toBe(4);
    expect(stepDay(7, 3, -1)).toBe(2);
    expect(stepDay(7, 6, 1)).toBe(6);
    expect(stepDay(7, 0, -1)).toBe(0);
  });
  it("starts from the last day going back and the first going forward when nothing is selected", () => {
    expect(stepDay(7, null, -1)).toBe(6);
    expect(stepDay(7, null, 1)).toBe(0);
  });
});

describe("fitnessSeries starting values", () => {
  it("builds later Rides on the starting values", () => {
    const s = fitnessSeries({
      loads: { "2026-11-02": 100 },
      start: { date: "2026-11-01", fitness: 40, fatigue: 60 },
      finalDay: "2026-11-02",
    });
    expect(s[1]!.form).toBeCloseTo(40 * kf - 60 * kt, 10);
    expect(s[1]!.fitness).toBeCloseTo(40 * kf * kf + 100 * (1 - kf), 10);
  });

  it("ignores starting values dated in the future, as if none were entered", () => {
    const loads = { "2026-11-01": 50 };
    const withFuture = fitnessSeries({
      loads,
      start: { date: "2026-12-01", fitness: 40, fatigue: 60 },
      finalDay: "2026-11-03",
    });
    expect(withFuture).toEqual(
      fitnessSeries({ loads, finalDay: "2026-11-03" }),
    );
  });
});

describe("imported Ride Load reaches the chart", () => {
  it("counts an imported Ride's Load in the daily Loads and the series", () => {
    const imported = {
      ...ride(at(2026, 10, 1), 70),
      loadSource: "heart rate" as const,
    };
    const loads = dailyLoads([imported]);
    const s = fitnessSeries({ loads, finalDay: "2026-10-03" });
    expect(s[0]?.load).toBe(70);
    expect(s[0]?.fitness).toBeCloseTo(70 * (1 - kf), 10);
  });
});

describe("Fitness and Fatigue match the Starting form on its date", () => {
  const steady = (days: number, load = 60) =>
    Object.fromEntries(
      Array.from({ length: days }, (_, i) => [
        localDay(new Date(2026, 8, 1 + i).getTime()),
        load,
      ]),
    );

  it("reads Fitness 73 and Fatigue 70 on the Starting form's date after 42 days of Rides, and later Rides continue from there", () => {
    const loads = { ...steady(42), "2026-10-13": 100 };
    const s = fitnessSeries({
      loads,
      start: { date: "2026-10-12", fitness: 73, fatigue: 70 },
      finalDay: "2026-10-16",
    });
    const day = s.find((d) => d.date === "2026-10-12");
    expect(day?.form).toBeCloseTo(3, 8);
    expect(day?.fitness).toBeCloseTo(73 * kf + 60 * (1 - kf), 8);
    expect(day?.fatigue).toBeCloseTo(70 * kt + 60 * (1 - kt), 8);
    const next = s.find((d) => d.date === "2026-10-13");
    expect(next?.fitness).toBeCloseTo(
      (day?.fitness ?? 0) * kf + 100 * (1 - kf),
      8,
    );
  });

  it("gives the same series as today for a Starting form dated on or before the first Ride", () => {
    const s = fitnessSeries({
      loads: { "2026-11-02": 100 },
      start: { date: "2026-11-01", fitness: 40, fatigue: 60 },
      finalDay: "2026-11-02",
    });
    expect(s[0]?.date).toBe("2026-11-01");
    expect(s[1]?.form).toBeCloseTo(40 * kf - 60 * kt, 10);
    expect(s[1]?.fitness).toBeCloseTo(40 * kf * kf + 100 * (1 - kf), 10);
  });

  it("starts from zero at the first Ride with no Starting form", () => {
    const s = fitnessSeries({ loads: steady(10, 73), finalDay: "2026-09-10" });
    expect(s[0]?.date).toBe("2026-09-01");
    expect(s[0]?.fitness).toBeCloseTo(73 * (1 - kf), 10);
  });

  it("moves the series to match a changed Starting form's numbers and date", () => {
    const loads = steady(30);
    const a = fitnessSeries({
      loads,
      start: { date: "2026-09-20", fitness: 50, fatigue: 55 },
      finalDay: "2026-09-30",
    });
    const b = fitnessSeries({
      loads,
      start: { date: "2026-09-25", fitness: 60, fatigue: 65 },
      finalDay: "2026-09-30",
    });
    const onA = a.find((d) => d.date === "2026-09-20");
    const onB = b.find((d) => d.date === "2026-09-25");
    expect(onA?.form).toBeCloseTo(-5, 8);
    expect(onB?.form).toBeCloseTo(-5, 8);
    expect(onB?.fitness).toBeCloseTo(60 * kf + 60 * (1 - kf), 8);
    expect(a.at(-1)?.fitness).not.toBeCloseTo(b.at(-1)?.fitness ?? 0, 3);
  });

  it("never lets Fitness go below zero before the date when the numbers cannot be reached", () => {
    const s = fitnessSeries({
      loads: steady(5, 73),
      start: { date: "2026-09-06", fitness: 1, fatigue: 1 },
      finalDay: "2026-09-08",
    });
    for (const d of s) {
      expect(d.fitness).toBeGreaterThanOrEqual(0);
      expect(d.fatigue).toBeGreaterThanOrEqual(0);
    }
    expect(s[0]?.fitness).toBeGreaterThan(0);
    expect(s[0]?.fitness).toBeCloseTo(73 * (1 - kf), 10);
  });

  it("derives Form and Form zone from the anchored Fitness and Fatigue", () => {
    const s = fitnessSeries({
      loads: steady(42),
      start: { date: "2026-10-12", fitness: 73, fatigue: 70 },
      finalDay: "2026-10-12",
    });
    const day = s.at(-1);
    expect(day?.form).toBeCloseTo(3, 8);
    expect(formZone(day?.form ?? 0).name).toBe("Grey zone");
  });
});

describe("forecastWindow", () => {
  const loads = { "2030-01-01": 80 };
  const ridden = fitnessSeries({ loads, finalDay: "2030-01-20" });
  const forecast = fitnessSeries({ loads, finalDay: "2030-02-19" });
  it("keeps recent ridden days then continues once at today", () => {
    const w = forecastWindow(ridden, forecast);
    expect(w?.today).toBe("2030-01-20");
    expect(w?.days[0]?.date).toBe("2030-01-06");
    expect(w?.days.at(-1)?.date).toBe("2030-02-19");
    expect(new Set(w?.days.map((d) => d.date)).size).toBe(w?.days.length);
  });
  it("is empty without history", () => {
    expect(forecastWindow([], forecast)).toBeNull();
  });
  it("leaves the ridden-only ranges alone for next month", () => {
    expect(fitnessWindow(ridden, "next month")).toHaveLength(ridden.length);
  });
});

describe("1713 days before the starting Fitness come from Rides only", () => {
  const loads = { "2026-11-08": 100 };
  const start = { date: "2026-12-20", fitness: 67, fatigue: 57 };
  it("1713-S1 days before the start equal the series without a start", () => {
    const withStart = fitnessSeries({ loads, start, finalDay: "2026-12-21" });
    const plain = fitnessSeries({ loads, finalDay: "2026-12-19" });
    expect(plain).toHaveLength(42);
    const before = withStart.filter((d) => d.date < "2026-12-20");
    expect(before).toEqual(plain);
    expect(
      withStart.find((d) => d.date === "2026-12-08")?.fatigue ?? Infinity,
    ).toBeLessThan(300);
  });
  it("1713-S2 the start day holds the given values", () => {
    const s = fitnessSeries({ loads, start, finalDay: "2026-12-21" });
    const plain = fitnessSeries({ loads, finalDay: "2026-12-19" });
    expect(s.find((x) => x.date === "2026-12-19")).toEqual(plain.at(-1));
    const d = s.find((x) => x.date === "2026-12-20");
    expect(d?.form).toBeCloseTo(10, 8);
    expect(d?.fitness).toBeCloseTo(67 * Math.exp(-1 / 42), 8);
    expect(d?.fatigue).toBeCloseTo(57 * Math.exp(-1 / 7), 8);
    expect(s.find((x) => x.date === "2026-12-21")?.fitness).toBeCloseTo(
      67 * Math.exp(-2 / 42),
      8,
    );
  });
});
