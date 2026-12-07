import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const tsx = readFileSync(new URL("./RideScreen.tsx", import.meta.url), "utf8");
const rules = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter((m) => (m[1] ?? "").split(",").some((s) => s.trim() === selector))
    .map((m) => m[2])
    .join("\n");

it("1023-S1 the Workout profile is a full-width in-flow strip after the nine pills, never over them", () => {
  const live = tsx.indexOf('className="ride-live"');
  const grid = tsx.indexOf('className="ride-grid"', live);
  const chart = tsx.indexOf('className="ride-live__chart"', live);
  expect(live).toBeGreaterThan(-1);
  expect(chart).toBeGreaterThan(grid);
  const chartRules = rules(".ride-live__chart");
  expect(chartRules).toContain("width: 100%");
  expect(chartRules).toMatch(/height:\s*\d/);
  expect(chartRules).not.toContain("position: absolute");
  expect(rules(".ride-live")).toContain("flex-direction: column");
});
