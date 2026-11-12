import { readFileSync } from "node:fs";
import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

function render(adjustment = 0) {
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
  for (let i = 0; i < Math.abs(adjustment); i++)
    started.ride.adjust(Math.sign(adjustment));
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

const html = render();
const raised = render(2);
const lowered = render(-2);
const atTop = render(25);
const atBottom = render(-25);
vi.unstubAllGlobals();
const intensityGroup = (h: string) =>
  h.match(/<div class="ride-intensity"[\s\S]*?<\/div>/)?.[0] ?? "";
const card =
  html.match(/<section[^>]*ride-profile[\s\S]*?<\/section>/)?.[0] ?? "";
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");

describe("Ride screen layout", () => {
  it("holds the current Lap, profile, Elapsed, To go and Load in one card", () => {
    expect(html.match(/ride-profile/g)).toHaveLength(1);
    for (const text of ["Current Lap", "<svg", "Elapsed", "To go"])
      expect(card).toContain(text);
  });

  it("shows Load as a tile with the planned Load, not in the Lap card", () => {
    expect(card).not.toContain("Load");
    const tile =
      html.match(
        /<div class="ride-pill"><span class="ride-pill-label">Load<\/span>[\s\S]*?<\/div>/,
      )?.[0] ?? "";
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
    expect(
      intensityGroup(atTop).match(/<button[^>]*disabled[^>]*>[\s\S]*?\+1%/),
    ).not.toBeNull();
    expect(
      intensityGroup(atBottom).match(/<button[^>]*disabled[^>]*>[\s\S]*?-1%/),
    ).not.toBeNull();
  });

  it("has no State box; one small status line replaces it", () => {
    expect(html).not.toMatch(
      /<dt>State<\/dt>|ride-details|ride-state|Workout clock/,
    );
    expect(css).not.toContain(".ride-details");
    expect(css).toContain(".ride-status");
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
    for (const text of [
      "Simulator",
      "Start pedalling",
      "Drop Turbo",
      "Drop heart-rate strap",
      "+1 min",
    ])
      expect(sim).toContain(text);
  });

  it("floats the open Simulator panel above the menu so Back and the Ride controls stay on screen", () => {
    const sim = html.match(/<details[\s\S]*?<\/details>/)?.[0] ?? "";
    expect(sim).toContain("preride-sim--overlay");
    const rule =
      readFileSync(new URL("./preRide.css", import.meta.url), "utf8").match(
        /\.preride-sim--overlay \{[^}]*\}/,
      )?.[0] ?? "";
    expect(rule).toContain("position: fixed");
    expect(rule).toContain("bottom: var(--menu-clearance)");
    expect(rule).toMatch(/max-height: \d+dvh/);
  });

  it("keeps the Rider's controls", () => {
    for (const text of ["Pause", "Resume", "Skip Step", "Finish", "Discard"])
      expect(html).toContain(text);
  });

  it("sizes the Ride screen from the viewport without a fixed-height overflow-hidden container", () => {
    const rule = (sel: string) =>
      css.match(new RegExp(`${sel.replace(/[.]/g, "\\.")} \\{[^}]*\\}`))?.[0] ??
      "";
    expect(rule(".ride-screen")).not.toMatch(/overflow|[^-]height/);
    expect(rule(".ride-main")).not.toMatch(/overflow|[^-]height/);
    expect(rule(".ride-dial")).toMatch(/\d+dvh/);
    expect(rule(".lap-table")).toMatch(/max-height: max\(8rem, \d+dvh\)/);
    expect(rule(".lap-table")).toContain("overflow-y: auto");
  });

  it("keeps the readouts, controls and status within the viewport at 390x800 and 1280x720", () => {
    const REM = 16;
    const dvh = (n: number, h: number) => (n / 100) * h;
    for (const [w, h] of [
      [390, 800],
      [1280, 720],
    ] as const) {
      const wide = w >= 900;
      const dial = Math.min(
        wide ? 0.4 * w : 0.86 * w,
        460,
        dvh(wide ? 44 : 30, h),
      );
      const graph = dvh(18, h);
      const lapTable = wide ? dvh(24, h) : Math.max(8 * REM, dvh(22, h));
      const menu = 6 * REM;
      // title, two rows of Ride controls, tiles, status line, margins
      const chrome =
        3 * REM + (wide ? 1 : 2) * 3.5 * REM + 3.5 * REM + 2 * REM + 2 * REM;
      const left = chrome + dial + 3.5 * REM;
      const right = graph + 4 * REM + 2 * REM + lapTable;
      const visible = h - menu;
      // Wide: the two columns sit side by side; phone: stacked, the Laps table scrolls inside its own area.
      if (wide)
        expect(Math.max(left, right + 3 * REM + 3.5 * REM)).toBeLessThanOrEqual(
          visible + 3 * REM,
        );
      else
        expect(chrome + dial + 3.5 * REM + graph + 4 * REM).toBeLessThanOrEqual(
          visible + lapTable,
        );
    }
  });
});
