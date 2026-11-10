// biome-ignore-all lint/style/noNonNullAssertion: indexed access is known present here; checked by tests
import { describe, expect, it } from "vitest";
import {
  dailyLoads,
  fitnessSeries,
  linkPlans,
  type PlannedWorkout,
  projectWeeks,
  type RideSummary,
} from "./index.js";

const at = (y: number, m: number, d: number, h = 8) =>
  new Date(y, m - 1, d, h).getTime();
const ride = (
  id: string,
  startedAt: number,
  load: number | null,
): RideSummary => ({
  outdoor: false,
  loadSource: "power",
  id,
  name: id,
  startedAt,
  durationSeconds: 3600,
  load,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: 140,
  distanceMeters: 30000,
  powerGraph: [],
});
const plan = (
  date: string,
  load: number | null,
  name = "Plan",
): PlannedWorkout => ({
  date,
  name,
  text: "10m 50%",
  load,
});
// 2026-11-09 is a Monday; today is Wednesday 2026-11-11.
const TODAY = "2026-11-11";

describe("linkPlans", () => {
  it("reports a Ride on a planned date as achieved with the percentage", () => {
    const [l] = linkPlans(
      [plan("2026-11-09", 80)],
      [ride("r", at(2026, 11, 9), 60)],
      TODAY,
    );
    expect(l).toMatchObject({ status: "achieved", percent: 75 });
    expect(l!.rides.map((r) => r.startedAt)).toEqual([at(2026, 11, 9)]);
  });

  it("allows over 100% regardless of which Workout was ridden", () => {
    const [l] = linkPlans(
      [plan("2026-11-09", 50, "Planned one")],
      [ride("other", at(2026, 11, 9), 100)],
      TODAY,
    );
    expect(l).toMatchObject({ status: "achieved", percent: 200 });
  });

  it("has no percentage when the planned Load is unknown", () => {
    const [l] = linkPlans(
      [plan("2026-11-09", null)],
      [ride("r", at(2026, 11, 9), 60)],
      TODAY,
    );
    expect(l).toMatchObject({ status: "achieved", percent: null });
  });

  it("reports a past plan with no Ride as not ridden", () => {
    const [l] = linkPlans([plan("2026-11-10", 80)], [], TODAY);
    expect(l).toMatchObject({ status: "not ridden", percent: null });
  });

  it("keeps today's and future plans as planned", () => {
    const links = linkPlans(
      [plan("2026-11-11", 80), plan("2026-11-12", 80)],
      [],
      TODAY,
    );
    expect(links.map((l) => l.status)).toEqual(["planned", "planned"]);
  });

  it("brings the plan back when the Ride is deleted", () => {
    const plans = [plan("2026-11-10", 80)];
    const rides = [ride("r", at(2026, 11, 10), 60)];
    expect(linkPlans(plans, rides, TODAY)[0]!.status).toBe("achieved");
    expect(linkPlans(plans, [], TODAY)[0]!.status).toBe("not ridden");
  });

  it("does not link a Ride on another date", () => {
    const [l] = linkPlans(
      [plan("2026-11-10", 80)],
      [ride("r", at(2026, 11, 9), 60)],
      TODAY,
    );
    expect(l).toMatchObject({ status: "not ridden", percent: null, rides: [] });
  });

  it("stores nothing: plans and rides are returned unchanged", () => {
    const p = plan("2026-11-10", 80);
    linkPlans([p], [ride("r", at(2026, 11, 10), 60)], TODAY);
    expect(Object.keys(p).sort()).toEqual(["date", "load", "name", "text"]);
  });
});

describe("projectWeeks", () => {
  it("totals planned and ridden Load per week, newest first", () => {
    const weeks = projectWeeks(
      [plan("2026-11-10", 80), plan("2026-11-13", 70)],
      [ride("a", at(2026, 11, 9), 40), ride("b", at(2026, 11, 2), 30)],
      TODAY,
    );
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-11-09", "2026-11-02"]);
    expect(weeks[0]).toMatchObject({ plannedLoad: 150, riddenLoad: 40 });
    expect(weeks[1]).toMatchObject({ plannedLoad: 0, riddenLoad: 30 });
  });

  it("projects with actual Load for Ride days, planned Load for future days, rest otherwise", () => {
    const rides = [ride("a", at(2026, 11, 9), 40)];
    const plans = [
      plan("2026-11-09", 90), // ridden: actual 40 wins
      plan("2026-11-10", 80), // past, not ridden: rest
      plan("2026-11-13", 70), // future: planned
    ];
    const [w] = projectWeeks(plans, rides, TODAY);
    const expected = fitnessSeries({
      loads: new Map([
        ["2026-11-09", 40],
        ["2026-11-13", 70],
      ]),
      finalDay: "2026-11-15",
    }).at(-1)!;
    expect(w!.projected).toEqual({
      fitness: expected.fitness,
      fatigue: expected.fatigue,
      form: expected.form,
    });
    expect(w!.projected!.fitness).toBeCloseTo(expected.fitness, 10);
  });

  it("decays across empty days after the last Load", () => {
    const [w] = projectWeeks(
      [plan("2026-11-09", null)],
      [ride("a", at(2026, 11, 2), 100)],
      TODAY,
    );
    const direct = fitnessSeries({
      loads: dailyLoads([ride("a", at(2026, 11, 2), 100)]),
      finalDay: "2026-11-15",
    }).at(-1)!;
    expect(w!.projected!.fitness).toBeCloseTo(direct.fitness, 10);
    expect(w!.projected!.fatigue).toBeLessThan(100 * (1 - Math.exp(-1 / 7)));
  });

  it("has no projection for a week before any Load", () => {
    const weeks = projectWeeks(
      [plan("2026-11-09", 80)],
      [ride("a", at(2026, 10, 26), 0)],
      TODAY,
    );
    expect(weeks.at(-1)!.projected).toBeNull();
  });

  it("starts from the Rider's starting Fitness when given", () => {
    const start = { date: "2026-11-01", fitness: 50, fatigue: 60 };
    const [w] = projectWeeks([plan("2026-11-12", 70)], [], TODAY, start);
    expect(w!.projected!.fitness).toBeGreaterThan(0);
    const direct = fitnessSeries({
      loads: new Map([["2026-11-12", 70]]),
      start,
      finalDay: "2026-11-15",
    }).at(-1)!;
    expect(w!.projected!.fitness).toBeCloseTo(direct.fitness, 10);
  });
});
