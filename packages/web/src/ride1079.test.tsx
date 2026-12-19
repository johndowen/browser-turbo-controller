import { readFileSync } from "node:fs";
import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

vi.stubGlobal("document", {
  visibilityState: "visible",
  hasFocus: () => true,
});
const sim = createSimulation();
const started = Ride.start({
  name: "Test",
  text: "Warmup\n- 5m 50%\n- 5m 90%",
  ftp: 200,
  riderWeight: 75,
  turbo: sim.turbo,
  heartRateStrap: sim.strap,
  powerMeter: null,
  clock: sim.clock,
  file: memoryRideFileStore().file("ride"),
});
if (!started.ok) throw new Error(started.message);
const html = renderToStaticMarkup(
  <RideScreen
    source={{ kind: "recovered", ride: started.ride, sim }}
    ftp={200}
    riderWeight={75}
    rideFiles={memoryRideFileStore()}
    devices={fresh()}
    onOpenDevices={() => undefined}
    onClose={() => undefined}
  />,
);
vi.unstubAllGlobals();
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const graph = readFileSync(
  new URL("./WorkoutGraph.tsx", import.meta.url),
  "utf8",
);

it("1079-S1 the gauge sits in a left column beside the Lap line and tiles", () => {
  const live = html.match(/<div class="ride-live"[\s\S]*$/)?.[0] ?? "";
  expect(live).toContain("ride-live__gauge");
  expect(live).toContain("ride-live__side");
  const side = live.slice(live.indexOf("ride-live__side"));
  expect(side).toContain("ride-lapline");
  expect(side).toContain("ride-vitals");
  expect(live.slice(0, live.indexOf("ride-live__side"))).toContain("ride-dial");
  expect(css).toMatch(
    /\.ride-live \.ride-readouts\s*\{\s*grid-template-columns:\s*minmax\(400px/,
  );
});

it("1079-S2 Heart rate, Cadence and Load have tiles and the gauge carries no bpm, rpm, Load line", () => {
  const vitals =
    html.match(/<section[^>]*ride-vitals[\s\S]*?<\/section>/)?.[0] ?? "";
  for (const label of ["Heart rate", "Cadence", "Load"])
    expect(vitals).toContain(`ride-pill-label">${label}<`);
  expect(html).not.toContain("ride-ring-labels");
  for (const colour of ["#ff5d73", "#4fd1c5", "#a78bfa"])
    expect(css.toLowerCase()).toContain(colour);
});

it("1079-S3 tiles are 12px apart, 8px on a phone, labels 14px and 12px", () => {
  const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  expect(tokens).toContain("--space-2: 8px");
  expect(tokens).toContain("--space-3: 12px");
  expect(tokens).toContain("--text-tile-label: 0.875rem");
  expect(css).toMatch(/\.ride-vitals[\s\S]*?gap:\s*var\(--space-3\)/);
  expect(css).toMatch(/\(max-width: 480px\)[\s\S]*?gap:\s*var\(--space-2\)/);
  expect(css).toContain("font-size: var(--text-tile-label)");
});

it("1079-S4 the controls sit in a bottom bar and every control shows its name", () => {
  const bar = html.match(/<section class="control-bar[\s\S]*$/)?.[0] ?? "";
  expect(html).toContain("control-bar--bottom");
  expect(html.indexOf("ride-live")).toBeLessThan(html.indexOf("control-bar "));
  expect(css).not.toMatch(/\.control-bar__label\s*\{\s*position:\s*absolute/);
  for (const name of ["Start", "−1%", "+1%", "Skip step", "Lap", "Finish"])
    expect(bar).toContain(name);
});

it("1079-S5 going back is a bordered Library button", () => {
  expect(html).toMatch(
    /class="[^"]*ride-back[^"]*"[^>]*>(<svg[\s\S]*?<\/svg>)?Library</,
  );
  expect(html).not.toContain("Back to library");
});

it("1079-S6 the chart legend is one list of entries, not text drawn inside the chart", () => {
  const items = [...graph.matchAll(/<li className="wk-graph__legend-/g)];
  expect(items.length).toBeGreaterThan(3);
  expect(graph).not.toMatch(/<text[^>]*wk-graph__legend/);
});
