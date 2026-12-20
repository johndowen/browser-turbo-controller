import { expect, it } from "vitest";
import type { SeasonPlan, SeasonPlanForm } from "./seasonPlan.js";

const mod = await import("./seasonPlan.js");
const run = (plan: SeasonPlan): SeasonPlanForm | string =>
  "seasonPlanFormFrom" in mod ? mod.seasonPlanFormFrom(plan) : "missing";
const empty = { name: "", date: "", start: "", end: "", targetFitness: "" };

it("1575-S1 a saved plan becomes the form that gives it back", () => {
  expect(
    run({
      holdFitness: 70,
      goals: [
        {
          kind: "peak",
          name: "Summer peak",
          date: "2030-07-01",
          targetFitness: 90,
        },
      ],
    }),
  ).toEqual({
    holdFitness: "70",
    goal: {
      ...empty,
      kind: "peak",
      name: "Summer peak",
      date: "2030-07-01",
      targetFitness: "90",
    },
  });
  expect(
    run({
      holdFitness: null,
      goals: [
        {
          kind: "raceSeason",
          name: "Cross",
          start: "2030-09-01",
          end: "2031-01-15",
        },
      ],
    }),
  ).toEqual({
    holdFitness: "",
    goal: {
      ...empty,
      kind: "raceSeason",
      name: "Cross",
      start: "2030-09-01",
      end: "2031-01-15",
    },
  });
  expect(run({ holdFitness: 70, goals: [] })).toEqual({
    holdFitness: "70",
    goal: { ...empty, kind: "" },
  });
  const plan: SeasonPlan = {
    holdFitness: null,
    goals: [{ kind: "peak", name: "Stage race", date: "2031-03-05" }],
  };
  const form = run(plan);
  expect(
    typeof form === "string" ? form : mod.seasonPlanFromForm(form),
  ).toEqual(plan);
});
