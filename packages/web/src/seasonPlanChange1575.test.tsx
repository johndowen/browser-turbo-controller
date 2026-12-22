import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SeasonPlanCard } from "./SeasonPlanCard.js";

const save = async () => undefined;

it("1575-S2 the card opens on a saved plan with its values and a Cancel", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanCard
      plan={{
        holdFitness: 70,
        goals: [
          {
            kind: "peak",
            name: "Summer peak",
            date: "2030-07-01",
            targetFitness: 90,
          },
        ],
      }}
      onSave={save}
      onDone={() => undefined}
    />,
  );
  for (const s of [
    "<h3>Change your season plan</h3>",
    'value="70"',
    '<option value="peak" selected="">Peak for a date</option>',
    'value="Summer peak"',
    'value="2030-07-01"',
    'value="90"',
    '<button type="submit">Save plan</button>',
    '<button type="button">Cancel</button>',
  ])
    expect(html).toContain(s);
  expect(html).not.toContain("plan this season");
});

it("1745-S4 the card opens on a plan with several goals, each removable", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanCard
      plan={{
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
          {
            kind: "raceSeason",
            name: "Cross",
            start: "2030-09-01",
            end: "2031-01-15",
          },
        ],
      }}
      onSave={save}
      onDone={() => undefined}
    />,
  );
  for (const s of [
    'value="Summer peak"',
    'value="Winter base"',
    'value="Cross"',
    "<legend>Goal 3</legend>",
    "Remove goal 1",
    "Remove goal 2",
    "Remove goal 3",
    '<button type="button">Add another goal</button>',
  ])
    expect(html).toContain(s);
  expect(html.match(/name="goalKind"/g)).toHaveLength(3);
});
