import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Ride, memoryRideFileStore } from "@turbo/core";
import { RideScreen, createSimulation } from "./RideScreen.js";

function render() {
  vi.stubGlobal("document", { visibilityState: "visible", hasFocus: () => true });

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
    <RideScreen source={{ kind: "recovered", ride: started.ride, sim }} ftp={200} riderWeight={75} rideFiles={memoryRideFileStore()} onClose={() => undefined} />,
  );
}

const html = render();
vi.unstubAllGlobals();
const card = html.match(/<section[^>]*ride-profile[\s\S]*?<\/section>/)?.[0] ?? "";
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");

describe("Ride screen layout", () => {
  it("holds the current Lap, profile, Elapsed, To go and Load in one card", () => {
    expect(html.match(/ride-profile/g)).toHaveLength(1);
    for (const text of ["Current Lap", "<svg", "Elapsed", "To go", "Load"]) expect(card).toContain(text);
  });

  it("has no Simulator fieldsets and no side controls column", () => {
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain("ride-controls");
    expect(html).not.toContain("ride-layout");
    expect(css).not.toMatch(/ride-controls|ride-layout/);
  });

  it("keeps the simulated Turbo's controls in the collapsed Simulator section", () => {
    const sim = html.match(/<details[\s\S]*?<\/details>/)?.[0] ?? "";
    expect(sim).not.toContain(" open");
    for (const text of ["Simulator", "Start pedalling", "Drop Turbo", "Drop heart-rate strap", "+1 min"]) expect(sim).toContain(text);
  });

  it("keeps the Rider's controls", () => {
    for (const text of ["Pause", "Resume", "Skip Step", "Finish", "Discard"]) expect(html).toContain(text);
  });
});
