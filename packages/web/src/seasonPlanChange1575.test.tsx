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
