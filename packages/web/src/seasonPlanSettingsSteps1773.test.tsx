import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

const mod = await import("./SeasonPlanSettings.js").catch(() => undefined);
const SeasonPlanSettings = mod?.SeasonPlanSettings;
const render = renderToStaticMarkup;

it("1773-S1 no plan with start aims shows the aims step, not the old form", () => {
  const html = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={null}
          today="2030-04-08"
          onSave={async () => undefined}
          start={{ step: "aims" }}
        />,
      )
    : "";
  expect(html).toContain(">What are you training for this season?</legend>");
  expect(html.split('name="seasonAim"').length - 1).toBe(4);
  expect(html).toContain(">Skip</button>");
  expect(html).not.toContain("Change your season plan");
  expect(html).not.toContain("No season plan yet.");
});

it("1773-S2 the fitness step is filled in with Fitness today", () => {
  const html = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={null}
          today="2030-04-08"
          onSave={async () => undefined}
          fitnessToday={63.6}
          start={{ step: "fitness", goals: [] }}
        />,
      )
    : "";
  expect(html).toContain('name="holdFitness"');
  expect(html).toContain('value="64"');
  expect(html).toContain("This is your Fitness today.");
});
