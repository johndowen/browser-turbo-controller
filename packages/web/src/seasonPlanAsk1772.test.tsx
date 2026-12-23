import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import * as ask from "./SeasonPlanAsk.js";

const base = { account: {}, signedIn: true, busy: false, answered: false };
const open = (s: Parameters<typeof ask.seasonPlanAskOpen>[0]) =>
  "seasonPlanAskOpen" in ask ? ask.seasonPlanAskOpen(s) : "missing";

it("1772-S1 the ask opens only for a signed-in, idle Rider whose account holds no plan and no asked mark", () => {
  expect([
    open(base),
    open({ ...base, account: undefined }),
    open({ ...base, signedIn: false }),
    open({ ...base, busy: true }),
    open({ ...base, answered: true }),
    open({ ...base, account: { seasonPlanAsked: true } }),
    open({
      ...base,
      account: { seasonPlan: { holdFitness: 70, goals: [] } },
    }),
  ]).toEqual([true, false, false, false, false, false, false]);
});

it("1772-S2 the ask is a dialog named Your season with Not now and the steps", () => {
  const Ask = "SeasonPlanAsk" in ask ? ask.SeasonPlanAsk : () => null;
  const html = renderToStaticMarkup(
    <Ask
      fitnessToday={63.6}
      onSave={async () => undefined}
      onAsked={() => undefined}
      onDone={() => undefined}
    />,
  );
  expect(html).toContain('role="dialog"');
  expect(html).toContain('aria-modal="true"');
  expect(html).toContain('aria-label="Your season"');
  expect(html).toContain('<button type="button" class="btn">Not now</button>');
  expect(html).toContain(">What are you training for this season?</legend>");
  expect(html).toContain(">Skip</button>");
  expect(html).not.toContain("What&#x27;s your plan this season?");
});

it("1781-S1 App.tsx names neither fitnessQuery nor ./accountFitness.js", () => {
  const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  expect(app.includes("fitnessQuery")).toBe(false);
  expect(app.includes("./accountFitness.js")).toBe(false);
});
