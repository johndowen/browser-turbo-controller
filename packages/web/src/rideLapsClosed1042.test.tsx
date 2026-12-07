import { readFileSync } from "node:fs";
import { foldRideFile, lapTable, memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { LapsCard } from "./LapTable.js";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

vi.stubGlobal("document", {
  visibilityState: "visible",
  hasFocus: () => true,
});
const sim = createSimulation();
const store = memoryRideFileStore();
const file = store.file("ride");
const started = Ride.start({
  name: "Test",
  text: "Warmup\n- 5m 50%\n- 5m 90%",
  ftp: 200,
  riderWeight: 75,
  turbo: sim.turbo,
  heartRateStrap: sim.strap,
  powerMeter: null,
  clock: sim.clock,
  file,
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

it("1042-S1 the Laps card is closed when the Ride screen first shows, and opening it shows the Laps table", () => {
  expect(html).toContain("Show 2 laps");
  expect(html).toMatch(/aria-expanded="false"/);
  expect(html).not.toContain("<table");
  const rows = lapTable(foldRideFile(file.lines()));
  const open = renderToStaticMarkup(
    <LapsCard rows={rows} open onToggle={() => undefined} timeLeft={null} />,
  );
  expect(open).toContain("<table");
});

it("1042-S2 the live chart is taller than 5rem", () => {
  const rule =
    [...css.matchAll(/\.ride-live__chart\s*\{([^}]*)\}/g)].at(-1)?.[1] ?? "";
  const rem = /height:\s*([\d.]+)rem/.exec(rule);
  expect(Number(rem?.[1])).toBeGreaterThan(5);
});
