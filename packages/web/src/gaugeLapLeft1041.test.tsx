import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PowerDial } from "./RideReadouts.js";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

function screen(text: string): string {
  vi.stubGlobal("document", {
    visibilityState: "visible",
    hasFocus: () => true,
  });
  const sim = createSimulation();
  const started = Ride.start({
    name: "Test",
    text,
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
  return html;
}

const workout = screen("Warmup\n- 5m 50%\n- 5m 90%");
const gaugeLap = (html: string) =>
  html.match(/<output[^>]*aria-label="Lap left"[^>]*>(.*?)<\/output>/)?.[1];

const dial = (lapLeft: string | null) =>
  renderToStaticMarkup(
    <PowerDial
      power={200}
      target={210}
      finished={false}
      zone={null}
      lapLeft={lapLeft}
      rings={{
        heartRate: { bpm: 150, scale: { min: 60, max: 165 } },
        cadence: 90,
        load: { done: 20.44, planned: 81.27 },
      }}
    />,
  );

it("1041-S1 a Lap with 4:59 left shows 4:59 on the gauge; a Free Ride shows no Lap time there", () => {
  expect(gaugeLap(dial("4:59"))).toBe("4:59");
  expect(gaugeLap(dial(null))).toBeUndefined();
  expect(gaugeLap(workout)).toBe("5:00");
});

it("1084-S2 the Lap time on the gauge keeps its 4:59 and 5:00 readings after the remaining word was added", () => {
  expect(gaugeLap(dial("4:59"))).toBe("4:59");
  expect(gaugeLap(workout)).toBe("5:00");
});
