import { expect, it } from "vitest";
import type { SeasonPlanForm } from "./seasonPlan.js";

const mod = await import("./seasonPlan.js");
const run = (form: SeasonPlanForm) =>
  "seasonPlanFromForm" in mod ? mod.seasonPlanFromForm(form) : "missing";
const none = {
  kind: "" as const,
  name: "",
  date: "",
  start: "",
  end: "",
  targetFitness: "",
};

it("1573-S1 a form becomes a plan with a hold, a goal or both", () => {
  expect(run({ holdFitness: "70", goal: none })).toEqual({
    holdFitness: 70,
    goals: [],
  });
  expect(
    run({
      holdFitness: "",
      goal: {
        ...none,
        kind: "peak" as const,
        name: " Summer peak ",
        date: "2030-07-01",
        targetFitness: "90",
      },
    }),
  ).toEqual({
    holdFitness: null,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  });
  expect(
    run({
      holdFitness: "70",
      goal: {
        ...none,
        kind: "raceSeason" as const,
        name: "Cross",
        start: "2030-09-01",
        end: "2031-01-15",
      },
    }),
  ).toEqual({
    holdFitness: 70,
    goals: [
      {
        kind: "raceSeason" as const,
        name: "Cross",
        start: "2030-09-01",
        end: "2031-01-15",
      },
    ],
  });
  const plan = run({
    holdFitness: "",
    goal: {
      ...none,
      kind: "peak" as const,
      name: "Stage race",
      date: "2031-03-05",
    },
  });
  if (plan === null || plan === "missing") throw new Error("no plan");
  expect(plan.goals).toHaveLength(1);
  expect(plan.goals[0]).toEqual({
    kind: "peak" as const,
    name: "Stage race",
    date: "2031-03-05",
  });
  expect("targetFitness" in (plan.goals[0] ?? {})).toBe(false);
});

it("1573-S2 a bad form gives no plan", () => {
  const forms: SeasonPlanForm[] = [
    { holdFitness: "", goal: none },
    { holdFitness: "abc", goal: none },
    {
      holdFitness: "70",
      goal: {
        ...none,
        kind: "base" as const,
        name: "Winter miles",
        start: "2030-03-01",
        end: "2030-02-01",
      },
    },
    {
      holdFitness: "70",
      goal: { ...none, kind: "peak" as const, name: "  ", date: "2030-07-01" },
    },
    {
      holdFitness: "70",
      goal: {
        ...none,
        kind: "peak" as const,
        name: "Summer peak",
        date: "1 July",
      },
    },
    {
      holdFitness: "70",
      goal: {
        ...none,
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: "0",
      },
    },
    {
      holdFitness: "70",
      goal: {
        ...none,
        kind: "raceSeason" as const,
        name: "Cross",
        start: "2030-09-01",
      },
    },
  ];
  for (const f of forms) expect(run(f)).toBeNull();
});
