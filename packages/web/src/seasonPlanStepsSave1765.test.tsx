import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod = await import("./SeasonPlanSteps.js").catch(() => undefined);
const SeasonPlanSteps = mod?.SeasonPlanSteps;
const none = () => undefined;
const save = () => Promise.resolve();

it("1765-S3 the fitness step offers the Fitness today", () => {
  const html = SeasonPlanSteps
    ? renderToStaticMarkup(
        <SeasonPlanSteps
          onSkip={none}
          onSave={save}
          fitnessToday={63.6}
          start={{ step: "fitness", goals: [] }}
        />,
      )
    : "";
  for (const t of [
    "Fitness to keep all year",
    'name="holdFitness"',
    'value="64"',
    "This is your Fitness today.",
    ">Next</button>",
  ])
    expect(html).toContain(t);
  expect(html).not.toContain('name="goalName"');
});

it("1765-S4 the summary says the plan and the saved step points to Settings", () => {
  const html = SeasonPlanSteps
    ? renderToStaticMarkup(
        <SeasonPlanSteps
          onSkip={none}
          onSave={save}
          start={{ step: "summary", plan: { holdFitness: 70, goals: [] } }}
        />,
      )
    : "";
  for (const t of [
    "Keeping Fitness near 70",
    ">Save</button>",
    ">Back</button>",
  ])
    expect(html).toContain(t);
  const saved = SeasonPlanSteps
    ? renderToStaticMarkup(
        <SeasonPlanSteps
          onSkip={none}
          onSave={save}
          start={{ step: "saved" }}
        />,
      )
    : "";
  expect(saved).toContain("You can change this any time in Settings.");
  expect(saved).toContain(">Done</button>");
  expect(saved).not.toContain(">Save</button>");
});
