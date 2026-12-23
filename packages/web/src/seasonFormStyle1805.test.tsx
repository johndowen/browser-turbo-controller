import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SeasonGoalEditor } from "./SeasonGoalEditor.js";
import { SeasonPlanAsk } from "./SeasonPlanAsk.js";
import { SeasonPlanSteps } from "./SeasonPlanSteps.js";

const count = (s: string, t: string) => s.split(t).length - 1;

it("1805-S1 the choices are four radio-option rows with one primary Next and a secondary Skip, and no card", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanSteps onSkip={() => undefined} />,
  );
  expect(count(html, 'class="radio-option"')).toBe(4);
  expect(html).toContain(
    '<button type="button" class="btn btn--primary">Next</button>',
  );
  expect(html).toContain('<button type="button" class="btn">Skip</button>');
  expect(html).not.toContain('class="card');
});

it("1805-S2 the goal editor puts each label above its field and the buttons in one form-actions", () => {
  const html = renderToStaticMarkup(
    <SeasonGoalEditor
      initial={{
        kind: "peak",
        name: "Summer",
        date: "2030-07-01",
        start: "",
        end: "",
        targetFitness: "",
      }}
      onSave={async () => undefined}
      onCancel={() => undefined}
    />,
  );
  expect(count(html, '<label class="field__label">')).toBe(4);
  expect(count(html, '<div class="form-actions">')).toBe(1);
});

it("1805-S4 the season ask has Not now and no Skip", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanAsk
      fitnessToday={null}
      onAsked={() => undefined}
      onSave={async () => undefined}
      onDone={() => undefined}
    />,
  );
  expect(html).toContain(">Not now</button>");
  expect(html).not.toContain(">Skip</button>");
});
