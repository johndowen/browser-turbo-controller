import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "./SettingsScreen.js";

const mod = await import("./SeasonPlanSettings.js").catch(() => undefined);
const SeasonPlanSettings = mod?.SeasonPlanSettings;
const seasonPlanSave = mod?.seasonPlanSave;
const render = renderToStaticMarkup;

it("1740-S1 shows today's phase and a Change plan button, no form", () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak" as const,
        name: "Summer peak",
        date: "2030-07-01",
        targetFitness: 90,
      },
    ],
  };
  const html = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={plan}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";
  expect(html).toContain(
    '<p class="season-phase">Build: 12 weeks to Summer peak</p>',
  );
  expect(html).toContain(
    '<button type="button" class="btn">Change plan</button>',
  );
  expect(html).not.toContain("<form");
  expect(
    readFileSync(new URL("./SeasonPlanSettings.tsx", import.meta.url), "utf8"),
  ).toContain("onDone={() => setEditing(false)}");
});

it("1740-S2 no plan shows the empty line, and the button only with onSave", () => {
  const a = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={null}
          today="2030-04-08"
          onSave={async () => undefined}
        />,
      )
    : "";
  const b = SeasonPlanSettings
    ? render(<SeasonPlanSettings plan={null} today="2030-04-08" />)
    : "";
  expect(a).toContain('<p class="season-phase">No season plan yet.</p>');
  expect(b).toContain('<p class="season-phase">No season plan yet.</p>');
  expect(a).toContain(
    '<button type="button" class="btn">Plan your season</button>',
  );
  expect(b).not.toContain("<button");
});

it("1740-S3 seasonPlanSave saves through onSaveAsync", async () => {
  const calls: unknown[][] = [];
  const account = {
    values: {},
    saveNote: null,
    onSave: () => undefined,
    onSaveAsync: async (...args: unknown[]) => {
      calls.push(args);
    },
  };
  const save = seasonPlanSave?.(account);
  await save?.({ holdFitness: 70, goals: [] });
  expect(calls).toEqual([["seasonPlan", { holdFitness: 70, goals: [] }]]);
  expect(seasonPlanSave?.(undefined)).toBeUndefined();
  expect(
    seasonPlanSave?.({ values: {}, saveNote: null, onSave: () => undefined }),
  ).toBeUndefined();
  expect(typeof save).toBe("function");
});

it("1740-S4 Settings has a Season plan section between Profile and Appearance", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const html = renderToStaticMarkup(
    <SettingsScreen
      library={library}
      commands={null}
      onChange={() => undefined}
      onBack={() => undefined}
      onRunSetup={() => undefined}
      onDataChanged={() => undefined}
      account={{
        values: { seasonPlan: { holdFitness: 70, goals: [] } },
        saveNote: null,
        onSave: () => undefined,
        onSaveAsync: async () => undefined,
      }}
    />,
  );
  expect(html).toMatch(
    /<details class="card section"[^>]*><summary class="section__title"><h3>Season plan<\/h3><\/summary>/,
  );
  expect(html).toContain(
    '<p class="season-phase">Hold: keeping Fitness near 70</p>',
  );
  expect(html).toContain(
    '<button type="button" class="btn">Change plan</button>',
  );
  const at = html.indexOf("<h3>Season plan</h3>");
  expect(at).toBeGreaterThan(html.indexOf("<h3>Profile</h3>"));
  expect(at).toBeLessThan(html.indexOf("<h3>Appearance</h3>"));
});

it("1742-S1 SeasonPlanSettings uses the shared Button, not a bare button", () => {
  const src = readFileSync(
    new URL("./SeasonPlanSettings.tsx", import.meta.url),
    "utf8",
  );
  expect(src).toContain('import { Button } from "./components.js";');
  expect(src).not.toContain("<button");
});

it("1742-S2 the Change plan and Plan your season buttons are shared btn buttons", () => {
  const onSave = async () => undefined;
  const a = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings
          plan={{ holdFitness: 70, goals: [] }}
          today="2030-04-08"
          onSave={onSave}
        />,
      )
    : "";
  const b = SeasonPlanSettings
    ? render(
        <SeasonPlanSettings plan={null} today="2030-04-08" onSave={onSave} />,
      )
    : "";
  expect(a).toContain('<button type="button" class="btn">Change plan</button>');
  expect(b).toContain(
    '<button type="button" class="btn">Plan your season</button>',
  );
});
