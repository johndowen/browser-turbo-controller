import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PowerDial } from "./RideReadouts.js";

const dial = (lapLeft: string | null) =>
  renderToStaticMarkup(
    <PowerDial
      power={200}
      target={210}
      finished={false}
      zone={null}
      lapLeft={lapLeft}
      rings={{
        heartRate: { bpm: 150, scale: { min: 60, max: 165 } },
        cadence: 90,
        load: { done: 20.44, planned: 81.27 },
      }}
    />,
  );

it("1084-S1 a Lap with 8:17 left shows 8:17 with the word remaining on its own line below it, outside the output", () => {
  const html = dial("8:17");
  expect(html).toMatch(/<output[^>]*aria-label="Lap left"[^>]*>8:17<\/output>/);
  expect(html).toMatch(
    /<output[^>]*aria-label="Lap left"[^>]*>8:17<\/output><span[^>]*class="ride-dial-lap-word"[^>]*>remaining<\/span>/,
  );
});

it("1084-S1 a Free Ride shows no remaining word under the gauge", () => {
  expect(dial(null)).not.toContain("remaining");
});
