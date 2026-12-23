import { expect, it } from "vitest";
import type { SeasonPlan, SeasonPlanForm } from "./seasonPlan.js";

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

const fromForms = (hold: string, forms: readonly SeasonPlanForm["goal"][]) =>
  "seasonPlanFromGoalForms" in mod
    ? mod.seasonPlanFromGoalForms(hold, forms)
    : "missing";
const toForms = (plan: SeasonPlan) =>
  "seasonPlanGoalForms" in mod ? mod.seasonPlanGoalForms(plan) : [];

const peakForm = {
  kind: "peak" as const,
  name: "Summer peak",
  date: "2030-07-01",
  start: "",
  end: "",
  targetFitness: "90",
};
const baseForm = {
  kind: "base" as const,
  name: "Winter base",
  date: "",
  start: "2029-11-01",
  end: "2030-02-28",
  targetFitness: "",
};

it("1745-S1 several goal forms become a plan with every goal", () => {
  expect(fromForms("70", [peakForm, baseForm])).toEqual({
    holdFitness: 70,
    goals: [
      {
        kind: "peak",
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
      {
        kind: "base",
        name: "Winter base",
        start: "2029-11-01",
        end: "2030-02-28",
      },
    ],
  });
});

it("1745-S2 one bad goal form gives no plan and no goals still holds", () => {
  expect(fromForms("70", [peakForm, { ...baseForm, name: "" }])).toBeNull();
  expect(fromForms("", [])).toBeNull();
  expect(fromForms("70", [])).toEqual({
    holdFitness: 70,
    goals: [],
  });
});

it("1745-S3 a plan becomes goal forms that give the same plan back", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
      {
        kind: "base" as const,
        name: "Winter base",
        start: "2029-11-01",
        end: "2030-02-28",
      },
      {
        kind: "raceSeason" as const,
        name: "Cross",
        start: "2030-09-01",
        end: "2031-01-15",
      },
    ],
  };
  const forms = toForms(plan);
  expect(forms).toHaveLength(3);
  expect(forms.map((f) => f.name)).toEqual([
    "Summer peak",
    "Winter base",
    "Cross",
  ]);
  expect(fromForms("70", forms)).toEqual(plan);
});

const goal = (
  patch: Partial<SeasonPlanForm["goal"]>,
): SeasonPlanForm["goal"] => ({
  ...none,
  ...patch,
});
const mistakes = (g: SeasonPlanForm["goal"]) =>
  "seasonGoalMistakes" in mod ? mod.seasonGoalMistakes(g) : "missing";

it("1801-S1 a goal form's mistakes are said by field", () => {
  expect(
    mistakes(
      goal({ kind: "peak", name: "  ", date: "", targetFitness: "300" }),
    ),
  ).toEqual({
    name: "Enter a name.",
    date: "Enter the date.",
    targetFitness: "A Fitness from 1 to 200, or leave it empty.",
  });
  expect(
    mistakes(
      goal({
        kind: "base",
        name: "Winter",
        start: "2030-03-01",
        end: "2030-02-01",
      }),
    ),
  ).toEqual({ end: "The end comes before the start." });
  expect(mistakes(goal({ kind: "raceSeason", name: "Cross" }))).toEqual({
    start: "Enter the start date.",
    end: "Enter the end date.",
  });
  expect(mistakes(goal({ kind: "", name: "C" }))).toEqual({
    kind: "Choose a kind.",
  });
  expect(
    mistakes(goal({ kind: "peak", name: "Summer peak", date: "2030-07-01" })),
  ).toEqual({});
});

it("1801-S2 no mistakes exactly when the form becomes a plan", () => {
  const peak = { kind: "peak" as const, name: "A", date: "2030-07-01" };
  const forms = [
    goal(peak),
    goal({ ...peak, targetFitness: "90" }),
    goal({ ...peak, targetFitness: "0" }),
    goal({ ...peak, date: "2030-7-1" }),
    goal({ kind: "base", name: "B", start: "2030-01-01", end: "2030-01-01" }),
    goal({ kind: "base", name: "B", start: "2030-01-02", end: "2030-01-01" }),
    goal({
      kind: "raceSeason",
      name: "",
      start: "2030-01-01",
      end: "2030-02-01",
    }),
    goal({ kind: "", name: "C" }),
  ];
  const clean = forms.map((f) => JSON.stringify(mistakes(f)) === "{}");
  expect(clean).toEqual([true, true, false, false, true, false, false, false]);
  expect(
    forms.map(
      (f) =>
        "seasonPlanFromGoalForms" in mod &&
        mod.seasonPlanFromGoalForms("", [f]) !== null,
    ),
  ).toEqual(clean);
});
