import { expect, it } from "vitest";

const mod = await import("./seasonPlan.js");
const run = (a: ("event" | "season" | "base" | "fit")[]) =>
  "seasonGoalFormsFor" in mod ? mod.seasonGoalFormsFor(a) : "missing";
const empty = { name: "", date: "", start: "", end: "", targetFitness: "" };

it("1759-S1 aims become one empty goal form each, in order, none for fit", () => {
  expect(run(["base", "event", "fit"])).toEqual([
    { kind: "peak", ...empty },
    { kind: "base", ...empty },
  ]);
  expect(run(["season"])).toEqual([{ kind: "raceSeason", ...empty }]);
  expect(run(["fit"])).toEqual([]);
});
