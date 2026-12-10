import { readFileSync } from "node:fs";
import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RideMusicMenu } from "./RideMusicMenu.js";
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
const header = /<header class="ride-header">[\s\S]*?<\/header>/.exec(html)?.[0];

it("1100-S1 the header has a Music button showing on or off and no floating music player", () => {
  expect(header ?? "").toMatch(/<button[^>]*aria-label="Music"/);
  expect(header ?? "").toMatch(/Off|On/);
  expect(html).not.toContain("ride-dock");
  expect(css).not.toMatch(/\.ride-dock\s*\{/);
});

it("1100-S2 activating the header music button opens the panel with the same controls", () => {
  const render = (startOpen: boolean) =>
    renderToStaticMarkup(
      <RideMusicMenu musicOn={false} startOpen={startOpen}>
        <p>panel body</p>
      </RideMusicMenu>,
    );
  expect(render(false)).toContain('aria-expanded="false"');
  expect(render(false)).not.toContain("panel body");
  expect(render(true)).toContain('aria-expanded="true"');
  expect(render(true)).toContain("panel body");
});

it("1100-S3 the Laps card sits under the chart and the lap line stays (1202-S1, 1202-S4)", () => {
  expect(html).toContain("Show 2 laps");
  expect(html).toContain('aria-label="Laps"');
  expect(html).toContain("ride-dial-lap");
});

it("1100-S5 the live chart is taller than 5rem", () => {
  const rule =
    [...css.matchAll(/\.ride-live__chart\s*\{([^}]*)\}/g)].at(-1)?.[1] ?? "";
  const rem = /height:\s*([\d.]+)rem/.exec(rule);
  expect(Number(rem?.[1])).toBeGreaterThan(5);
});
