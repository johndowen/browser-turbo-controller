import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const editorMod = await import("./SeasonGoalEditor.js").catch(() => undefined);
const SeasonGoalEditor = editorMod?.SeasonGoalEditor;
const mod = await import("./SeasonPlanSettings.js").catch(() => undefined);
const SeasonPlanSettings = mod?.SeasonPlanSettings;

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
  ],
};

it("1793-S1 the goal editor shows one goal's fields and Save and Cancel", () => {
  const html = SeasonGoalEditor
    ? renderToStaticMarkup(
        <SeasonGoalEditor
          initial={{
            kind: "peak",
            name: "Summer peak",
            date: "2030-07-01",
            start: "",
            end: "",
            targetFitness: "90",
          }}
          onSave={async () => undefined}
          onCancel={() => undefined}
        />,
      )
    : "";
  for (const part of [
    '<form class="season-goal-form">',
    '<option value="peak" selected="">Peak for a date</option>',
    'name="goalName"',
    'value="Summer peak"',
    'name="goalDate"',
    'value="2030-07-01"',
    'name="goalTarget"',
    'value="90"',
    '<button type="button" class="btn">Cancel</button>',
  ])
    expect(html).toContain(part);
  expect(html).toMatch(
    /<button[^>]*type="submit" class="btn btn--primary">Save<\/button>/,
  );
  expect(html).not.toContain('name="goalStart"');
});

it("1793-S2 the list offers Edit on each goal and Add, with no form", () => {
  const render = (p: typeof plan) =>
    SeasonPlanSettings
      ? renderToStaticMarkup(
          <SeasonPlanSettings
            plan={p}
            today="2030-04-08"
            onSave={async () => undefined}
          />,
        )
      : "";
  const add =
    '<button type="button" class="btn">Add a race, season or base</button>';
  const html = render(plan);
  expect(html).toContain(
    '<button aria-label="Edit Winter base" type="button" class="btn btn--compact">Edit</button>',
  );
  expect(html).toContain(
    '<button aria-label="Edit Summer peak" type="button" class="btn btn--compact">Edit</button>',
  );
  expect(html).toContain(add);
  expect(html).not.toContain("<form");
  const empty = render({ holdFitness: 70, goals: [] });
  expect(empty).toContain(add);
  expect(empty).not.toContain("<ul");
});
