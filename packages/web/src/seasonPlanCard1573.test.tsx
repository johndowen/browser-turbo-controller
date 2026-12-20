import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SeasonPlanCard } from "./SeasonPlanCard.js";

it("1573-S3 the card asks for a goal with its dates as well as the Fitness to hold", () => {
  const html = renderToStaticMarkup(
    <SeasonPlanCard plan={null} onSave={async () => undefined} />,
  );
  for (const part of [
    'name="goalKind"',
    '<option value="peak">Peak for a date</option>',
    '<option value="raceSeason">Race season</option>',
    '<option value="base">Base miles</option>',
    'name="goalName"',
    'name="goalDate"',
    'name="goalStart"',
    'name="goalEnd"',
    'name="goalTarget"',
    "<h3>What&#x27;s your plan this season?</h3>",
    'name="holdFitness"',
    '<button type="submit">Save plan</button>',
  ]) {
    expect(html).toContain(part);
  }
});
