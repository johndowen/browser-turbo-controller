// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  buildCalendar,
  dailyLoads,
  fitnessSeries,
  type RideSummary,
} from "./index.js";

const ride = (
  id: string,
  startedAt: number,
  extra: Partial<RideSummary> = {},
): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id,
  name: id,
  startedAt,
  durationSeconds: 3600,
  load: 50,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: 140,
  distanceMeters: 30000,
  powerGraph: [],
  ...extra,
});
// Local times, so the tests hold in any time zone.
const at = (y: number, m: number, d: number, h = 8) =>
  new Date(y, m - 1, d, h).getTime();

describe("buildCalendar", () => {
  it("is empty without Rides", () => {
    expect(buildCalendar([])).toEqual([]);
  });

  it("groups Rides into Monday-start weeks, newest first, with every Ride on a shared day", () => {
    // 2026-11-02 is a Monday.
    const weeks = buildCalendar([
      ride("sun", at(2026, 11, 1)),
      ride("mon-am", at(2026, 11, 2, 7)),
      ride("mon-pm", at(2026, 11, 2, 18)),
      ride("sat", at(2026, 11, 7)),
    ]);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-11-02", "2026-10-26"]);
    expect(weeks[0]!.days[0]!.date).toBe("2026-11-02");
    expect(weeks[0]!.days[0]!.rides.map((r) => r.id)).toEqual([
      "mon-am",
      "mon-pm",
    ]);
    expect(weeks[0]!.days[5]!.rides.map((r) => r.id)).toEqual(["sat"]);
    expect(weeks[1]!.days[6]!.rides.map((r) => r.id)).toEqual(["sun"]);
  });

  it("totals time, distance and Load per week, ignoring missing distance and Load", () => {
    const [week] = buildCalendar([
      ride("a", at(2026, 11, 2), {
        durationSeconds: 1800,
        distanceMeters: 10000,
        load: 20.5,
      }),
      ride("b", at(2026, 11, 4), {
        durationSeconds: 600,
        distanceMeters: null,
        load: null,
      }),
      ride("c", at(2026, 11, 4, 18), {
        durationSeconds: 60,
        distanceMeters: 500,
        load: 1,
      }),
    ]);
    expect(week).toMatchObject({
      rideCount: 3,
      durationSeconds: 2460,
      distanceMeters: 10500,
      load: 21.5,
    });
  });

  it("keeps empty weeks between Rides, with zero totals", () => {
    const weeks = buildCalendar([
      ride("new", at(2026, 11, 3)),
      ride("old", at(2026, 10, 14)),
    ]);
    expect(weeks.map((w) => w.weekStart)).toEqual([
      "2026-11-02",
      "2026-10-26",
      "2026-10-19",
      "2026-10-12",
    ]);
    expect(weeks[1]).toMatchObject({
      rideCount: 0,
      durationSeconds: 0,
      distanceMeters: 0,
      load: 0,
    });
    expect(weeks[1]!.days).toHaveLength(7);
  });

  describe("week Fitness", () => {
    const rides = [
      ride("a", at(2026, 10, 14), { load: 100 }),
      ride("b", at(2026, 11, 3), { load: 60 }),
    ];
    const series = fitnessSeries({
      loads: dailyLoads(rides),
      finalDay: "2026-11-08",
    });
    const on = (date: string) => series.find((d) => d.date === date)!;

    it("shows the end-of-week Fitness, Fatigue and Form from the Fitness series, with Ramp as the Fitness change over the week", () => {
      const weeks = buildCalendar(rides, "2026-11-08");
      const first = weeks[weeks.length - 1];
      expect(weeks[0]!.fitness).toEqual({
        fitness: on("2026-11-08").fitness,
        fatigue: on("2026-11-08").fatigue,
        form: on("2026-11-08").form,
        ramp: on("2026-11-08").fitness - on("2026-11-01").fitness,
      });
      // The first week has no earlier Fitness, so Ramp is its whole Fitness.
      expect(first!.fitness!.ramp).toBeCloseTo(on("2026-10-18").fitness, 10);
    });

    it("gives weeks with no Rides a Ramp that falls with Fitness", () => {
      const quiet = buildCalendar(rides, "2026-11-08")[1]!;
      expect(quiet.rideCount).toBe(0);
      expect(quiet.fitness!.ramp).toBeLessThan(0);
    });

    it("calculates Ramp across a year boundary", () => {
      const r = [
        ride("dec", at(2025, 12, 29), { load: 80 }),
        ride("jan", at(2026, 1, 6), { load: 80 }),
      ];
      const s = fitnessSeries({ loads: dailyLoads(r), finalDay: "2026-01-11" });
      const f = (d: string) => s.find((x) => x.date === d)!.fitness;
      const [w] = buildCalendar(r, "2026-01-11");
      expect(w!.weekStart).toBe("2026-01-05");
      expect(w!.fitness!.ramp).toBeCloseTo(
        f("2026-01-11") - f("2026-01-04"),
        10,
      );
    });

    it("shows values as of today for the current week and none for a week that has not started", () => {
      const current = buildCalendar(rides, "2026-11-05")[0]!;
      expect(current.fitness!.fitness).toBe(on("2026-11-05").fitness);
      expect(
        buildCalendar([ride("future", at(2026, 11, 20))], "2026-11-05")[0]!
          .fitness,
      ).toBeNull();
    });
  });
});

describe("buildCalendar starting values", () => {
  it("matches the Fitness series and ignores Rides before the start date", () => {
    const start = { date: "2026-11-04", fitness: 40, fatigue: 60 };
    const rides = [
      ride("a", new Date(2026, 9, 1, 9).getTime(), { load: 999 }),
      ride("b", new Date(2026, 10, 5, 9).getTime(), { load: 80 }),
    ];
    const week = buildCalendar(rides, "2026-11-08", start).find(
      (w) => w.weekStart === "2026-11-02",
    )!;
    const series = fitnessSeries({
      loads: dailyLoads(rides),
      start,
      finalDay: "2026-11-08",
    });
    const end = series[series.length - 1]!;
    expect(week.fitness!.fitness).toBeCloseTo(end.fitness, 10);
    expect(week.fitness!.fatigue).toBeCloseTo(end.fatigue, 10);
    expect(week.fitness!.ramp).toBeCloseTo(end.fitness - 40, 10);
  });
});

describe("buildCalendar extra days", () => {
  it("keeps older weeks holding only an extra day", () => {
    const weeks = buildCalendar(
      [ride("a", at(2026, 11, 4))],
      "2026-11-08",
      undefined,
      ["2026-10-20"],
    );
    expect(weeks.map((w) => w.weekStart)).toEqual([
      "2026-11-02",
      "2026-10-26",
      "2026-10-19",
    ]);
  });
});
