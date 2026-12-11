import { readFileSync } from "node:fs";
import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

const confirmCss = readFileSync(
  new URL("./components.css", import.meta.url),
  "utf8",
);
const rideCss = readFileSync(new URL("./ride.css", import.meta.url), "utf8");
const finishMod = await import("./finishConfirm.js").catch(() => undefined);

function rule(css: string, selector: string): string {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    const sels = (m[1] ?? "").split(",").map((s) => s.trim());
    if (sels.includes(selector)) out.push(m[2] ?? "");
  }
  return out.join(";");
}

function startedRide() {
  const sim = createSimulation();
  const started = Ride.start({
    name: "Test",
    text: "Warmup\n- 5m 50%",
    ftp: 200,
    riderWeight: 75,
    turbo: sim.turbo,
    heartRateStrap: sim.strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("r"),
  });
  if (!started.ok) throw new Error(started.message);
  return started.ride;
}

function screenHtml() {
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
  return renderToStaticMarkup(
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
}

it("1198-S1 the Finish dialog is anchored to the Ride chart's box, not the window, at 1080x1920 and 1280x800", async () => {
  const html = screenHtml();
  const slot = /data-confirm-anchor="ride-chart"/.exec(html);
  const chartAt = html.indexOf('data-testid="ride-live-chart"');
  const statusAt = html.indexOf("ride-statusbar");
  expect(slot?.index).toBeGreaterThan(chartAt);
  expect(slot?.index).toBeLessThan(statusAt);
  expect(rule(rideCss, ".ride-live__chart")).toMatch(/position:\s*relative/);
  const anchored = rule(confirmCss + rideCss, ".dialog-backdrop--chart");
  expect(anchored).toMatch(/position:\s*absolute/);
  expect(anchored).toMatch(/inset:\s*0/);
  const asked: unknown[] = [];
  await finishMod?.finishAfterAsking(startedRide(), async (...a: unknown[]) => {
    asked.push(a[2]);
    return false;
  });
  expect(asked).toEqual([{ anchor: "ride-chart" }]);
});

it("1198-S2 the chart-anchored dialog stays within the chart and leaves the controls bar uncovered", () => {
  const html = screenHtml();
  const slotAt = html.indexOf('data-confirm-anchor="ride-chart"');
  const controlsAt = html.search(/ride-controls|ride-statusbar/);
  expect(slotAt).toBeGreaterThan(-1);
  expect(slotAt).toBeLessThan(controlsAt);
  const anchored = rule(confirmCss + rideCss, ".dialog-backdrop--chart");
  expect(anchored).toMatch(/position:\s*absolute/);
  expect(anchored).not.toMatch(/position:\s*fixed/);
});

it("1198-S4 every other confirmation stays fixed over the whole window", () => {
  const base = rule(confirmCss, ".dialog-backdrop");
  expect(base).toMatch(/position:\s*fixed/);
  expect(base).toMatch(/inset:\s*0/);
  expect(base).toMatch(/place-items:\s*center/);
});

it("1198-S3 Keep riding or Escape leaves the Ride unchanged; Finish and save finishes it", async () => {
  const ride = startedRide();
  const before = JSON.stringify(ride.state);
  expect(
    await finishMod?.finishAfterAsking(ride, async () => false),
  ).toBeNull();
  expect(JSON.stringify(ride.state)).toBe(before);
  const done = await finishMod?.finishAfterAsking(ride, async () => true);
  expect(done).toBeDefined();
  expect(done).not.toBeNull();
});
