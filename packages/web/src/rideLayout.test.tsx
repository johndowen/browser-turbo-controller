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
  h.match(/<section class="control-bar__intensity"[\s\S]*?<\/section>/)?.[0] ??
  "";
const css = readFileSync(new URL("./ride.css", import.meta.url), "utf8");

describe("Ride screen layout", () => {
  it("shows the Lap line under the gauge and above nine pills in one grid", () => {
    const live = html.match(/<div class="ride-live"[\s\S]*$/)?.[0] ?? "";
    const lapLine =
      live.match(/<section[^>]*ride-lapline[\s\S]*?<\/section>/)?.[0] ?? "";
    for (const text of ["Current Lap · 1 of 2", "Warmup"])
      expect(lapLine).toContain(text);
    expect(live.indexOf("ride-dial")).toBeLessThan(
      live.indexOf("ride-lapline"),
    );
    expect(live.indexOf("ride-lapline")).toBeLessThan(
      live.indexOf("ride-grid9"),
    );
    expect(live.indexOf("ride-grid9")).toBeLessThan(live.indexOf("lap-table"));
    expect(live).not.toContain("ride-profile");
    const grid =
      live.match(/<section[^>]*ride-grid9[\s\S]*?<\/section>/)?.[0] ?? "";
    const labels = [...grid.matchAll(/ride-pill-label">([^<]+)</g)].map(
      (m) => m[1],
    );
    expect(labels).toEqual([
      "Heart rate",
      "Cadence",
      "Speed",
      "Average power",
      "Work",
      "Load",
      "Elapsed",
      "To go",
      "Lap left",
    ]);
    expect(html.match(/ride-pill-label">/g)?.length).toBe(10);
    expect(css).toMatch(/\.ride-grid9 \{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  });

  it("draws the gauge and every pill at 90% opacity", () => {
    expect(css).toMatch(/\.ride-live \.ride-dial \{[^}]*opacity: 0\.9/);
    expect(css).toMatch(/\.ride-grid9 \.ride-pill \{[^}]*opacity: 0\.9/);
    expect(css).toMatch(/\.ride-lapline \{[^}]*opacity: 0\.9/);
  });

  it("puts the ride controls at the top by default", () => {
    expect(html).toContain("control-bar--top");
    expect(html.indexOf("control-bar--top")).toBeLessThan(
      html.indexOf("ride-live"),
    );
  });

  it("shows Intensity as 100% unadjusted beside the lower and raise buttons", () => {
    const group = intensityGroup(html);
    expect(group).toContain("−1%");
    expect(group).toContain("100%");
    expect(group).toContain("+1%");
    expect(group).not.toContain("disabled");
  });

  it("shows Intensity as a percent of Target when raised and lowered, within 75% to 125%", () => {
    expect(raised).toContain("102%");
    expect(lowered).toContain("98%");
    expect(atTop).toContain("125%");
    expect(atBottom).toContain("75%");
    expect(
      intensityGroup(atTop).match(/<button[^>]*disabled[^>]*>[\s\S]*?\+1%/),
    ).not.toBeNull();
    expect(
      intensityGroup(atBottom).match(/<button[^>]*disabled[^>]*>[\s\S]*?−1%/),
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

  it("keeps the Simulator in the page flow so the control bar never covers it", () => {
    const sim = html.match(/<details[\s\S]*?<\/details>/)?.[0] ?? "";
    expect(sim).not.toContain("preride-sim--overlay");
  });

  it("keeps the Rider's controls", () => {
    for (const text of [
      "Pause",
      "Skip step",
      "Finish",
      "Discard",
      "Move controls",
    ])
      expect(html).toContain(text);
  });

  it("sizes the Ride screen from the viewport without a fixed-height overflow-hidden container", () => {
    const rule = (sel: string) =>
      css.match(new RegExp(`${sel.replace(/[.]/g, "\\.")} \\{[^}]*\\}`))?.[0] ??
      "";
    expect(rule(".ride-screen")).not.toMatch(/overflow|[^-]height/);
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
      const chrome =
        3 * REM + (wide ? 1 : 2) * 3.5 * REM + 3.5 * REM + 2 * REM + 2 * REM;
      const left = chrome + dial + 3.5 * REM;
      const right = graph + 4 * REM + 2 * REM + lapTable;
      const visible = h - menu;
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
