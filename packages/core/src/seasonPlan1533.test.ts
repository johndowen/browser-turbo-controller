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

it("1569-S1 holdFitnessPlan turns text into a plan and refuses bad text", async () => {
  const mod: Record<string, unknown> = await import("./seasonPlan.js");
  const fn = mod.holdFitnessPlan;
  const hold = (t: string, c: unknown): unknown =>
    typeof fn === "function" ? fn(t, c) : undefined;
  expect(hold("70", null)).toEqual({ holdFitness: 70, goals: [] });
  const goals = [
    {
      kind: "base",
      name: "Winter miles",
      start: "2030-01-01",
      end: "2030-02-28",
    },
  ];
  expect(hold(" 85 ", { holdFitness: null, goals })).toEqual({
    holdFitness: 85,
    goals,
  });
  for (const t of ["", "abc", "0", "201", "70.5"])
    expect(hold(t, null)).toBeNull();
});

it("1571-S1 phaseGoal names the goal that decides today", () => {
  const plan: SeasonPlan = {
    holdFitness: 70,
    goals: [
      {
        kind: "base",
        name: "Winter miles",
        start: "2030-01-01",
        end: "2030-02-28",
      },
      {
        kind: "peak",
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  };
  const pg = season?.phaseGoal;
  expect(pg?.(plan, "2030-06-20")).toEqual(plan.goals[1]);
  expect(pg?.(plan, "2030-01-10")).toEqual(plan.goals[0]);
  expect(pg?.(plan, "2030-07-02")).toBeNull();
});

it("2326-S4 seasonPlanFrom reads a stored plan and refuses anything else", () => {
  const mod: Record<string, unknown> = { ...season };
  const fn = mod.seasonPlanFrom;
  const read = (v: unknown): unknown =>
    typeof fn === "function" ? fn(v) : undefined;
  const goals = [
    { kind: "peak", name: "A", date: "2027-03-01" },
    { kind: "base", name: "B", start: "2027-01-01", end: "2027-01-31" },
  ];
  expect(read({ holdFitness: null, goals })).toEqual({
    holdFitness: null,
    goals,
  });
  expect(read({ holdFitness: "70", goals: [] })).toBeNull();
  expect(
    read({ holdFitness: 70, goals: [{ kind: "other", name: "B" }] }),
  ).toBeNull();
  expect(read("x")).toBeNull();
});
