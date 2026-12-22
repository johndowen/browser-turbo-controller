import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FitnessView } from "./FitnessView.js";
import { waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const render = (accountSettings: object) =>
  renderToStaticMarkup(
    <FitnessView
      library={library}
      waiting={waitingRidesFrom(memoryRideFileStore())}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
      accountSettings={accountSettings}
    />,
  );
const gone = [
  "season-phase",
  "Race season: Always racing",
  "Change plan",
  "Change your season plan",
  "plan this season",
  "Plan your season",
  "Not now",
];
const read = (f: string) =>
  readFileSync(new URL(`./${f}`, import.meta.url), "utf8");

it("1709-S1 Fitness shows no season plan form, buttons or phase line", () => {
  const saved = render({
    seasonPlan: {
      holdFitness: null,
      goals: [
        {
          kind: "raceSeason",
          name: "Always racing",
          start: "2000-01-01",
          end: "2999-12-31",
        },
      ],
    },
  });
  const none = render({});
  for (const text of gone) {
    expect(saved).not.toContain(text);
    expect(none).not.toContain(text);
  }
});

it("1709-S2 no screen file saves or shows a season plan", () => {
  for (const f of [
    "FitnessView.tsx",
    "CalendarView.tsx",
    "AccountFitness.tsx",
    "AccountCalendar.tsx",
  ])
    expect(read(f)).not.toContain("saveSeasonPlan");
  for (const f of ["FitnessView.tsx", "CalendarView.tsx"])
    for (const w of ["SeasonPlanAsk", "SeasonPlanCard", "SeasonPhaseLine"])
      expect(read(f)).not.toContain(w);
});
