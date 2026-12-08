import { memoryRideFileStore, Ride } from "@turbo/core";
import { expect, it, vi } from "vitest";
import { createSimulation } from "./RideScreen.js";

const mod = await import("./finishConfirm.js").catch(() => undefined);

function running() {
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
    file: memoryRideFileStore().file("r"),
  });
  vi.unstubAllGlobals();
  if (!started.ok) throw new Error(started.message);
  sim.skip(60_000);
  return started.ride;
}

it("1101-S1 Finish asks 'Finish and save this Ride?' with Finish and save / Keep riding while the Ride keeps recording", async () => {
  const ride = running();
  const asked: Array<[string, unknown]> = [];
  let phaseWhileAsking: string | undefined;
  const result = await mod?.finishAfterAsking(ride, async (m, l) => {
    asked.push([m, l]);
    phaseWhileAsking = ride.state?.phase;
    return false;
  });
  expect(asked).toEqual([
    [
      "Finish and save this Ride?",
      { confirm: "Finish and save", cancel: "Keep riding" },
    ],
  ]);
  expect(phaseWhileAsking).not.toBe("finished");
  expect(result).toBeNull();
});

it("1101-S2 Keep riding or Escape closes the dialog and the Ride continues unchanged; Finish and save finishes it", async () => {
  const ride = running();
  const before = JSON.stringify(ride.state);
  expect(await mod?.finishAfterAsking(ride, async () => false)).toBeNull();
  expect(JSON.stringify(ride.state)).toBe(before);
  const done = await mod?.finishAfterAsking(ride, async () => true);
  expect(done).not.toBeNull();
  expect(done).toBeDefined();
});
