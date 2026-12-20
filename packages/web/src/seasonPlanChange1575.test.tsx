import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FitnessView } from "./FitnessView.js";
import { SeasonPlanCard } from "./SeasonPlanCard.js";
import { waitingRidesFrom } from "./waitingRides.js";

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

const library = await Library.open(memoryLibraryStore(), () => "id");
const render = (accountSettings: object, withSave = true) =>
  renderToStaticMarkup(
    <FitnessView
      library={library}
      waiting={waitingRidesFrom(memoryRideFileStore())}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      accountSettings={accountSettings}
      saveSeasonPlan={withSave ? save : undefined}
    />,
  );
const saved = { seasonPlan: { holdFitness: 70, goals: [] } };

it("1575-S3 Fitness offers Change plan only with a saved plan and a way to save", () => {
  const html = render(saved);
  expect(html.slice(html.indexOf("</h2>"))).toContain(
    '<button type="button">Change plan</button>',
  );
  expect(html).not.toContain("Change your season plan");
  expect(render({})).not.toContain("Change plan");
  expect(render(saved, false)).not.toContain("Change plan");
});
