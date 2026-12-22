import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SeasonPlanAsk } from "./SeasonPlanAsk.js";
import { SeasonPlanCard } from "./SeasonPlanCard.js";

const save = async () => undefined;

it("1569-S2 the card asks a Rider with no plan and is empty otherwise", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanCard plan={null} onSave={save} />,
  );
  expect(html).toContain("<h3>What&#x27;s your plan this season?</h3>");
  expect(html).toContain("Fitness to hold all year");
  expect(html).toContain('name="holdFitness"');
  expect(html).toContain('<button type="submit">Save plan</button>');
  expect(
    renderToStaticMarkup(
      <SeasonPlanCard plan={{ holdFitness: 70, goals: [] }} onSave={save} />,
    ),
  ).toBe("");
  expect(renderToStaticMarkup(<SeasonPlanCard plan={null} />)).toBe("");
});

it("1577-S1 the card offers Not now only when asking with a way to dismiss", () => {
  const h = renderToStaticMarkup(
    <SeasonPlanCard plan={null} onSave={save} onDismiss={() => undefined} />,
  );
  expect(h).toContain("<h3>What&#x27;s your plan this season?</h3>");
  expect(h).toContain(
    '<button type="submit">Save plan</button><button type="button">Not now</button>',
  );
  expect(
    renderToStaticMarkup(<SeasonPlanCard plan={null} onSave={save} />),
  ).not.toContain("Not now");
  expect(
    renderToStaticMarkup(
      <SeasonPlanCard
        plan={{ holdFitness: 70, goals: [] }}
        onSave={save}
        onDone={() => undefined}
        onDismiss={() => undefined}
      />,
    ),
  ).toContain('<button type="button">Cancel</button>');
});

const askHtml = (ask: "open" | "dismissed" | "reopened") =>
  renderToStaticMarkup(
    <SeasonPlanAsk ask={ask} onAsk={() => undefined} onSave={save} />,
  );

it("1577-S2 the ask is one button once put away and the question otherwise", () => {
  expect(askHtml("dismissed")).toBe(
    '<button type="button">Plan your season</button>',
  );
  for (const a of ["open", "reopened"] as const) {
    expect(askHtml(a)).toContain("<h3>What&#x27;s your plan this season?</h3>");
    expect(askHtml(a)).toContain('<button type="button">Not now</button>');
    expect(askHtml(a)).not.toContain("Plan your season");
  }
});
