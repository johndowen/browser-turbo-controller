import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { weekRangeLabel } from "./format.js";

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

it("1789-S1 lists each goal in date order with kind, dates and a Remove button", () => {
  const html = SeasonPlanSettings
    ? renderToStaticMarkup(
        <SeasonPlanSettings
          plan={plan}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";
  const phase = '<p class="season-phase">Build: 12 weeks to Summer peak</p>';
  expect(html).toContain(phase);
  expect(html.indexOf('<ul class="season-goals">')).toBeGreaterThan(
    html.indexOf(phase),
  );
  expect(html.match(/<li/g)?.length).toBe(2);
  expect(html.indexOf(">Winter base</span>")).toBeGreaterThan(-1);
  expect(html.indexOf(">Winter base</span>")).toBeLessThan(
    html.indexOf(">Summer peak</span>"),
  );
  expect(html).toContain(">Base miles</span>");
  expect(html).toContain(">Peak for a date</span>");
  expect(html).toContain(
    `>${weekRangeLabel("2029-11-01", "2030-02-28")}</span>`,
  );
  expect(html).toContain(
    `>${new Date(2030, 6, 1).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>`,
  );
  expect(html).toContain(
    '<button aria-label="Remove Winter base" type="button" class="btn btn--compact">Remove</button>',
  );
  expect(html).toContain(
    '<button aria-label="Remove Summer peak" type="button" class="btn btn--compact">Remove</button>',
  );
  expect(html).not.toContain("<form");
});

it("1789-S2 without onSave the goals show and no button does", () => {
  const html = SeasonPlanSettings
    ? renderToStaticMarkup(
        <SeasonPlanSettings plan={plan} today="2030-04-08" />,
      )
    : "";
  expect(html).toContain(">Winter base</span>");
  expect(html).toContain(">Summer peak</span>");
  expect(html).not.toContain("<button");
});
