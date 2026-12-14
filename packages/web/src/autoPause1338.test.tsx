import { memoryRideFileStore, Ride } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSimulation, RideScreen } from "./RideScreen.js";
import { fresh } from "./testDevices.js";

function paused() {
  vi.stubGlobal("document", {
    visibilityState: "visible",
    hasFocus: () => true,
  });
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
    file: memoryRideFileStore().file("ride"),
  });
  vi.unstubAllGlobals();
  if (!started.ok) throw new Error(started.message);
  const ride = started.ride;
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      sim.skip(1000);
      ride.tick();
    }
  };
  sim.turbo.setPedalling(true);
  sim.turbo.setPower(150);
  run(2);
  sim.turbo.setPedalling(false);
  run(6);
  const html = () => {
    vi.stubGlobal("document", {
      visibilityState: "visible",
      hasFocus: () => true,
    });
    const out = renderToStaticMarkup(
      <RideScreen
        source={{ kind: "recovered", ride, sim }}
        ftp={200}
        riderWeight={75}
        rideFiles={memoryRideFileStore()}
        devices={fresh()}
        onOpenDevices={() => undefined}
        onClose={() => undefined}
      />,
    );
    vi.unstubAllGlobals();
    return out;
  };
  return { ride, run, html };
}

it("1338-S3 the status says the Rider stopped pedalling, the button reads Resume, and pressing it resumes then pauses again only after 5 seconds", () => {
  const { ride, run, html } = paused();
  expect(ride.state.pauseReason).toBe("stopped-pedalling");
  const page = html();
  expect(page).toContain("you stopped pedalling");
  expect(page).toContain("carries on when you pedal");
  expect(page).toContain("Resume");
  expect(ride.resume().ok).toBe(true);
  expect(ride.state.phase).toBe("riding");
  run(5);
  expect(ride.state.phase).toBe("riding");
  run(1);
  expect(ride.state.pauseReason).toBe("stopped-pedalling");
});
