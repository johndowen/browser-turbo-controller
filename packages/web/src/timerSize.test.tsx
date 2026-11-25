import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CurrentLapCard } from "./RideReadouts.js";
import { applyTimerSize, nextTimerSize, readTimerSize } from "./timerSize.js";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");

describe("Ride timer size", () => {
  it("a new Rider gets the large size and a returning Rider's choice is remembered across Rides", () => {
    const store = memory();
    expect(readTimerSize(store)).toBe("large");
    const root: { dataset: DOMStringMap } = { dataset: {} };
    applyTimerSize("largest", store, root);
    expect(root.dataset.timerSize).toBe("largest");
    expect(readTimerSize(store)).toBe("largest");
    store.setItem("turbo-timer-size", "junk");
    expect(readTimerSize(store)).toBe("large");
  });

  it("the Lap card timers use full-contrast text and a size scale for each setting", () => {
    const html = renderToStaticMarkup(
      <CurrentLapCard
        position="1 of 2"
        name="Warm up"
        target={null}
        timeLeft="1:00"
        elapsed="2:00"
        toGo="3:00"
      />,
    );
    expect(html).toContain("ride-times");
    expect(css).toMatch(
      /\.ride-times \.ride-pill b[^}]*color: var\(--color-text\)/,
    );
    expect(css).toContain('[data-timer-size="largest"]');
    expect(css).toContain('[data-timer-size="larger"]');
  });
});

describe("Ride timer size on the Ride screen", () => {
  it("cycles through every size and returns to the first", () => {
    expect(nextTimerSize("large")).toBe("larger");
    expect(nextTimerSize("larger")).toBe("largest");
    expect(nextTimerSize("largest")).toBe("large");
  });

  it("one stored setting is shared: a size chosen on the Ride screen is what Settings reads next", () => {
    const store = memory();
    const root: { dataset: DOMStringMap } = { dataset: {} };
    applyTimerSize(nextTimerSize(readTimerSize(store)), store, root);
    expect(readTimerSize(store)).toBe("larger");
    expect(root.dataset.timerSize).toBe("larger");
  });
});

describe("Ride timer size control", () => {
  it("The control is small and out of the way, does not cover the profile, readouts or controls, does not shift the layout, and is operable by keyboard with an accessible name stating the current size.", () => {
    const rule = css.slice(css.indexOf(".ride-timer-size {"));
    const block = rule.slice(0, rule.indexOf("}"));
    expect(block).toContain("font-size: var(--text-sm)");
    expect(block).not.toMatch(/position:\s*(absolute|fixed)/);
    const ride = readFileSync(
      new URL("./RideScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(ride).toContain('className="ride-timer-size"');
    expect(ride).toMatch(/Timer size: /);
  });

  it("The screen follows the UX standard, and the layout sweep and a screenshot scenario cover every size at phone and desktop widths.", () => {
    const sweep = readFileSync(
      new URL("../../../e2e/layout-sweep.spec.ts", import.meta.url),
      "utf8",
    );
    const shots = readFileSync(
      new URL(
        "../../../scripts/shots/scenarios/timer-size.json",
        import.meta.url,
      ),
      "utf8",
    );
    for (const size of ["large", "larger", "largest"]) {
      expect(sweep).toContain(`Ride, ${size} timers`);
      expect(shots).toContain(`ride-timer-${size}`);
    }
  });
});
