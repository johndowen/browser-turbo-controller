import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RouteShape } from "./CardRouteMap.js";
import { PowerDial } from "./RideReadouts.js";

const SCALE = { min: 60, max: 165 };
const SWEEP = 0.75;

type Rings = {
  heartRate: { bpm: number | null; scale: { min: number; max: number } };
  cadence: number | null;
  load: { done: number; planned: number } | null;
};

const render = (rings: Rings, power: number | null = 200) =>
  renderToStaticMarkup(
    <PowerDial
      power={power}
      target={210}
      finished={false}
      zone={{ id: "Z3", name: "Tempo", colour: "#ffaa00" }}
      rings={rings}
    />,
  );

const ring = (html: string, name: string) => {
  const tag = html.match(
    new RegExp(`<circle[^>]*data-ring="${name}"[^>]*>`),
  )?.[0];
  if (!tag) return null;
  const dash = tag.match(/stroke-dasharray="([\d.]+) ([\d.]+)"/);
  const radius = Number(tag.match(/ r="([\d.]+)"/)?.[1]);
  const length = 2 * Math.PI * radius;
  return {
    fraction: dash ? Number(dash[1]) / (length * SWEEP) : Number.NaN,
    stroke: tag.match(/ stroke="([^"]+)"/)?.[1],
    radius,
  };
};

const label = (html: string, name: string) =>
  html.match(
    new RegExp(`data-ring-label="${name}"[^>]*>(.*?)</(?:span|div|li)>`),
  )?.[1] ?? "";
const text = (s: string) => s.replace(/<[^>]*>/g, "");

const full: Rings = {
  heartRate: { bpm: 150, scale: SCALE },
  cadence: 90,
  load: { done: 20, planned: 81 },
};

it("1021-S1 heart rate 150 bpm fills a second ring inside the power ring in its own colour, labelled bpm 150", () => {
  const html = render(full);
  const hr = ring(html, "heart-rate");
  const power = ring(html, "power");
  expect(hr).not.toBeNull();
  expect(hr?.fraction).toBeCloseTo((150 - 60) / (165 - 60), 2);
  expect(hr?.radius).toBeLessThan(power?.radius ?? 0);
  expect(hr?.stroke).not.toBe(power?.stroke);
  expect(text(label(html, "heart-rate"))).toContain("150");
  expect(text(label(html, "heart-rate"))).toContain("bpm");
});

it("1021-S2 cadence 90 rpm fills a third ring inside the heart-rate ring on a 0 to 120 rpm scale, labelled rpm 90", () => {
  const html = render(full);
  const cad = ring(html, "cadence");
  const hr = ring(html, "heart-rate");
  expect(cad).not.toBeNull();
  expect(cad?.fraction).toBeCloseTo(0.75, 2);
  expect(cad?.radius).toBeLessThan(hr?.radius ?? 0);
  expect(cad?.stroke).not.toBe(hr?.stroke);
  expect(text(label(html, "cadence"))).toContain("90");
  expect(text(label(html, "cadence"))).toContain("rpm");
});

it("1021-S3 Workout Ride with 20 of 81 Load fills the innermost ring to 20/81 labelled Load 20 / 81; a Free Ride draws no Load ring", () => {
  const html = render(full);
  const load = ring(html, "load");
  expect(load).not.toBeNull();
  expect(load?.fraction).toBeCloseTo(20 / 81, 2);
  expect(load?.radius).toBeLessThan(ring(html, "cadence")?.radius ?? 0);
  expect(text(label(html, "load"))).toContain("20.0 / 81.0");
  expect(text(label(html, "load"))).toContain("Load");
  const free = render({ ...full, load: null });
  expect(ring(free, "load")).toBeNull();
  expect(label(free, "load")).toBe("");
});

it("1021-S4 no strap and no cadence draws empty rings with a dash, never a made-up number", () => {
  const html = render({
    heartRate: { bpm: null, scale: SCALE },
    cadence: null,
    load: null,
  });
  expect(ring(html, "heart-rate")?.fraction).toBe(0);
  expect(ring(html, "cadence")?.fraction).toBe(0);
  expect(text(label(html, "heart-rate"))).toContain("–");
  expect(text(label(html, "cadence"))).toContain("–");
  expect(text(label(html, "heart-rate"))).not.toMatch(/\d/);
  expect(text(label(html, "cadence"))).not.toMatch(/\d/);
});

it("1021-S5 power Step: outer ring on the 0 to 350 W scale in the Zone colour, target tick at the target, centre shows power and Zone", () => {
  const html = render(full, 175);
  const tag = html.match(/<circle[^>]*stroke="#ffaa00"[^>]*>/)?.[0] ?? "";
  const dash = tag.match(/stroke-dasharray="([\d.]+) ([\d.]+)"/);
  const radius = Number(tag.match(/ r="([\d.]+)"/)?.[1]);
  const fraction = dash
    ? Number(dash[1]) / (2 * Math.PI * radius * SWEEP)
    : Number.NaN;
  expect(fraction).toBeCloseTo(0.5, 2);
  expect(html).toContain('data-testid="dial-target"');
  expect(html).toContain("rotate(");
  expect(html).toMatch(/<output[^>]*>175<\/output>/);
  expect(html.replace(/<[^>]*>/g, "")).toContain("Z3 Tempo");
});

it("2440-S2 the dial and route draw a Threshold edge under the colour, none for other Zones", () => {
  const dial = (zone: { id: string; name: string; colour: string }) =>
    renderToStaticMarkup(
      <PowerDial
        power={200}
        target={210}
        finished={false}
        rings={null}
        zone={zone}
      />,
    );
  const z4 = dial({
    id: "Z4",
    name: "Threshold",
    colour: "var(--color-zone-4)",
  });
  const edge = z4.match(/<circle[^>]*data-ring="power-edge"[^>]*>/)?.[0] ?? "";
  expect(edge).toContain('stroke="var(--color-zone-4-edge)"');
  expect(edge).toContain('stroke-width="18"');
  expect(z4.indexOf('data-ring="power-edge"')).toBeGreaterThanOrEqual(0);
  expect(z4.indexOf('data-ring="power-edge"')).toBeLessThan(
    z4.indexOf('data-ring="power"'),
  );
  expect(
    dial({ id: "Z2", name: "Endurance", colour: "var(--color-zone-2)" }).match(
      /<circle[^>]*data-ring="power-edge"[^>]*>/,
    )?.[0],
  ).toContain('stroke="transparent"');
  const route = renderToStaticMarkup(
    <RouteShape
      points={[
        [0, 0, 1],
        [1, 1, 1],
        [2, 2, 3],
        [3, 3, 3],
      ]}
    />,
  );
  expect(route.match(/<path/g)?.length).toBe(1);
  expect(route).toContain('stroke="var(--color-zone-4-edge)"');
  expect(route).toContain('stroke-width="7"');
  expect(route.indexOf("<path")).toBeLessThan(route.indexOf("<polyline"));
  expect(
    renderToStaticMarkup(
      <RouteShape
        points={[
          [0, 0, 1],
          [1, 1, 1],
        ]}
      />,
    ),
  ).not.toContain("<path");
  expect(
    readFileSync(new URL("./components.css", import.meta.url), "utf8").replace(
      /\s+/g,
      " ",
    ),
  ).toContain(
    '[fill="var(--color-zone-4)"] { stroke: var(--color-zone-4-edge); stroke-width: 2px; paint-order: stroke; vector-effect: non-scaling-stroke; }',
  );
});
