import { expect, it } from "vitest";
import type { SeasonPlan } from "./seasonPlan.js";

const season = await import("./seasonPlan.js").catch(() => undefined);

it("1533-S1 a peak goal sets base, build, peak and hold by weeks out", () => {
  const plan: SeasonPlan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak",
        name: "Summer peak",
        date: "2031-07-01",
        targetFitness: 90,
      },
    ],
  };
  const cases: [string, string, string][] = [
    ["2031-01-01", "base", "Base: 26 weeks to Summer peak"],
    ["2031-04-07", "base", "Base: 13 weeks to Summer peak"],
    ["2031-04-08", "build", "Build: 12 weeks to Summer peak"],
    ["2031-05-01", "build", "Build: 9 weeks to Summer peak"],
    ["2031-06-17", "peak", "Peak: 2 weeks to Summer peak"],
    ["2031-07-01", "peak", "Peak: Summer peak today"],
    ["2031-07-02", "hold", "Hold: keeping Fitness near 70"],
  ];
  for (const [day, phase, reason] of cases) {
    expect(season?.seasonPhase(plan, day)).toEqual({ phase, reason });
  }
});

it("1533-S2 race season and base goals count between start and end", () => {
  const plan: SeasonPlan = {
    holdFitness: null,
    goals: [
      {
        kind: "raceSeason",
        name: "Cyclocross",
        start: "2030-09-01",
        end: "2031-01-31",
      },
      {
        kind: "base",
        name: "Winter miles",
        start: "2031-02-01",
        end: "2031-03-31",
      },
    ],
  };
  const hold = { phase: "hold", reason: "Hold: no goal ahead" };
  const race = { phase: "race season", reason: "Race season: Cyclocross" };
  expect(season?.seasonPhase(plan, "2030-08-31")).toEqual(hold);
  expect(season?.seasonPhase(plan, "2030-09-01")).toEqual(race);
  expect(season?.seasonPhase(plan, "2031-01-31")).toEqual(race);
  expect(season?.seasonPhase(plan, "2031-02-15")).toEqual({
    phase: "base",
    reason: "Base: Winter miles",
  });
  expect(season?.seasonPhase(plan, "2031-04-01")).toEqual(hold);
});

it("1533-S3 the nearest goal decides and a tie goes peak, race season, base", () => {
  const a: SeasonPlan = {
    holdFitness: 70,
    goals: [
      {
        kind: "base",
        name: "Winter miles",
        start: "2031-01-01",
        end: "2031-03-31",
      },
      { kind: "peak", name: "Stage race", date: "2031-03-05" },
    ],
  };
  expect(season?.seasonPhase(a, "2031-02-25")).toEqual({
    phase: "peak",
    reason: "Peak: 2 weeks to Stage race",
  });
  const b: SeasonPlan = {
    holdFitness: null,
    goals: [
      {
        kind: "raceSeason",
        name: "Spring races",
        start: "2031-02-01",
        end: "2031-05-31",
      },
      {
        kind: "base",
        name: "Winter miles",
        start: "2031-01-01",
        end: "2031-02-28",
      },
    ],
  };
  expect(season?.seasonPhase(b, "2031-02-10")).toEqual({
    phase: "base",
    reason: "Base: Winter miles",
  });
  const c: SeasonPlan = {
    holdFitness: null,
    goals: [
      {
        kind: "base",
        name: "Winter miles",
        start: "2031-01-01",
        end: "2031-03-05",
      },
      { kind: "peak", name: "Stage race", date: "2031-03-05" },
    ],
  };
  expect(season?.seasonPhase(c, "2031-03-01")).toEqual({
    phase: "peak",
    reason: "Peak: 1 week to Stage race",
  });
});

it("1533-S4 a plan with no goals holds", () => {
  expect(
    season?.seasonPhase({ holdFitness: null, goals: [] }, "2031-01-01"),
  ).toEqual({
    phase: "hold",
    reason: "Hold: no goal ahead",
  });
  expect(
    season?.seasonPhase({ holdFitness: 70, goals: [] }, "2031-01-01"),
  ).toEqual({
    phase: "hold",
    reason: "Hold: keeping Fitness near 70",
  });
});
