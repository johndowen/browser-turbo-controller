import { expect, it } from "vitest";
import type { SeasonPlan } from "./seasonPlan.js";

const mod = await import("./seasonPlan.js");
const run = (plan: SeasonPlan) =>
  "seasonPlanSummary" in mod ? mod.seasonPlanSummary(plan) : "missing";

it("1765-S1 goals are said in order of their first day", () => {
  expect(
    run({
      holdFitness: null,
      goals: [
        { kind: "peak", name: "Summer peak", date: "2030-07-01" },
        { kind: "base", name: "Base", start: "2029-11-01", end: "2030-02-28" },
      ],
    }),
  ).toBe("Base until 28 Feb, then Summer peak on 1 Jul");
});

it("1765-S2 the Fitness to keep and no goals are said too", () => {
  expect(
    run({
      holdFitness: 70,
      goals: [
        {
          kind: "raceSeason",
          name: "Cross",
          start: "2030-09-01",
          end: "2031-01-15",
        },
      ],
    }),
  ).toBe("Cross until 15 Jan, keeping Fitness near 70");
  expect(run({ holdFitness: 70, goals: [] })).toBe("Keeping Fitness near 70");
  expect(run({ holdFitness: null, goals: [] })).toBe("Just staying fit");
});
