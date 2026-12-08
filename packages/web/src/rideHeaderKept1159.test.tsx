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

it("1159-S3 the header keeps the back button, name and subtitle", () => {
  expect(html).toMatch(/ride-back[^>]*>(<svg[\s\S]*?<\/svg>)?Library</);
  expect(html).toContain("ride-title-name");
  expect(html).toContain("ride-subtitle");
});
