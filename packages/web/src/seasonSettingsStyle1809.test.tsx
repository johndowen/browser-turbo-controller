import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod = await import("./SeasonPlanSettings.js").catch(() => undefined);
const SeasonPlanSettings = mod?.SeasonPlanSettings;

it("1809-S1 the season settings stack their buttons in form-actions rows", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "base" as const,
        name: "Winter",
        start: "2030-01-01",
        end: "2030-02-28",
      },
    ],
  };
  const html = SeasonPlanSettings
    ? renderToStaticMarkup(
        <SeasonPlanSettings
          plan={plan}
          today="2030-01-10"
          onSave={async () => undefined}
        />,
      )
    : "";
  expect(
    html.split('<div class="season-settings form-stack">').length - 1,
  ).toBe(1);
  expect(html.split('<div class="form-actions">').length - 1).toBe(3);
});
