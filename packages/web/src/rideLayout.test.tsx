import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Ride, memoryRideFileStore } from "@turbo/core";
import { RideScreen, createSimulation } from "./RideScreen.js";

function render(adjustment = 0) {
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
  for (let i = 0; i < Math.abs(adjustment); i++) started.ride.adjust(Math.sign(adjustment));
  return renderToStaticMarkup(
    <RideScreen source={{ kind: "recovered", ride: started.ride, sim }} ftp={200} riderWeight={75} rideFiles={memoryRideFileStore()} onClose={() => undefined} />,
  );
}

const html = render();
const raised = render(2);
const lowered = render(-2);
const atTop = render(25);
const atBottom = render(-25);
vi.unstubAllGlobals();
const intensityGroup = (h: string) => h.match(/<div class="ride-intensity"[\s\S]*?<\/div>/)?.[0] ?? "";
const card = html.match(/<section[^>]*ride-profile[\s\S]*?<\/section>/)?.[0] ?? "";
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");

describe("Ride screen layout", () => {
  it("holds the current Lap, profile, Elapsed, To go and Load in one card", () => {
    expect(html.match(/ride-profile/g)).toHaveLength(1);
    for (const text of ["Current Lap", "<svg", "Elapsed", "To go"]) expect(card).toContain(text);
  });

  it("shows Load as a tile with the planned Load, not in the Lap card", () => {
    expect(card).not.toContain("Load");
    const tile = html.match(/<div class="ride-pill"><span class="ride-pill-label">Load<\/span>[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(tile).toMatch(/<b>(–|\d+)<\/b>/);
    expect(html.match(/ride-pill-label">Intensity/g)).toHaveLength(1);
  });

  it("shows Intensity as 100% unadjusted beside the lower and raise buttons", () => {
    const group = intensityGroup(html);
    expect(group).toContain("-1%");
    expect(group).toContain("100%");
    expect(group).toContain("+1%");
    expect(group).not.toContain("disabled");
  });

  it("shows Intensity as a percent of plan when raised and lowered, within 75% to 125%", () => {
    expect(raised).toContain("102%");
    expect(lowered).toContain("98%");
    expect(atTop).toContain("125%");
    expect(atBottom).toContain("75%");
    expect(intensityGroup(atTop).match(/<button[^>]*disabled[^>]*>[\s\S]*?\+1%/)).not.toBeNull();
    expect(intensityGroup(atBottom).match(/<button[^>]*disabled[^>]*>[\s\S]*?-1%/)).not.toBeNull();
  });

  it("has no State box; one small status line shows Gaps and dropped devices", () => {
    expect(html).not.toMatch(/<dt>State<\/dt>|ride-details|ride-state/);
    expect(html.match(/<p[^>]*ride-status[^>]*>[\s\S]*?<\/p>/)?.[0]).toContain("Gaps: none");
    expect(html).not.toContain("Workout clock");
  });

  it("fits the viewport without scrolling during a Ride, with large controls", () => {
    const rule = (sel: string) => css.match(new RegExp(`^${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`, "m"))?.[1] ?? "";
    expect(rule(".ride-screen")).toMatch(/height: calc\(100dvh/);
    expect(rule(".ride-screen")).toContain("overflow: hidden");
    expect(rule(".ride-dial")).toMatch(/dvh/);
    expect(rule(".ride-main > .lap-table")).toContain("min-height: 0");
    expect(css).not.toMatch(/\.lap-table \{[^}]*max-height: \d+px/);
    expect(css).toMatch(/\.ride-actions button \{[^}]*min-height: 3\.5rem/);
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
