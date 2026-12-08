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

it("1159-S1 the Ride header has no Ride chip", () => {
  expect(html).not.toContain("ride-header__chip");
  expect(html).toMatch(/<header class="ride-header">/);
  expect(html).toContain("ride-back");
  expect(html).toContain("ride-title-name");
  expect(html).toContain("ride-subtitle");
});

it("1159-S2 .ride-back is one rule block that matches the control bar buttons", () => {
  const blocks = [
    ...css.matchAll(/(^|\n)([^{}\n]*\.ride-back[^{}]*)\{([^}]*)\}/g),
  ];
  const outer = blocks.filter((b) => !(b[2] ?? "").startsWith(" "));
  expect(outer).toHaveLength(1);
  expect(blocks.length).toBeLessThanOrEqual(2);
  const body = outer[0]?.[3] ?? "";
  expect(body).toContain("min-height: 48px");
  expect(body).toContain("border-radius: var(--radius-button)");
  expect(body).toContain("border: 1px solid var(--color-border-subtle)");
  expect(body).toContain("background: var(--color-surface-raised)");
  expect(body).toContain("font-size: var(--text-md)");
});
