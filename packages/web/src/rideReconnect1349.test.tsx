import { memoryRideFile, Ride, simulatedHeartRateStrap } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createSimulation } from "./RideScreen.js";
import { adoptConnectedTurbo } from "./recoveredRide.js";
import { fresh } from "./testDevices.js";

describe("1349-S1 recovery", () => {
  it("1349-S1 a Ride recovered with a dropped strap gets heart-rate-return once the strap is connected, with no button press", () => {
    const sim = createSimulation();
    const file = memoryRideFile();
    const started = Ride.start({
      name: "Test",
      text: "Warmup\n- 5m 50%",
      ftp: 200,
      riderWeight: 75,
      turbo: sim.turbo,
      heartRateStrap: sim.strap,
      powerMeter: null,
      clock: sim.clock,
      file,
    });
    if (!started.ok) throw new Error(started.message);
    const result = Ride.recover({
      file: memoryRideFile(file.lines()),
      clock: sim.clock,
    });
    if (!result.ok) throw new Error(result.message);
    const ride = result.ride;
    expect(ride.state.heartRate).toBe("dropped");
    const devices = fresh();
    devices.pairSensor("strap", simulatedHeartRateStrap(140));
    adoptConnectedTurbo(ride, devices);
    expect(ride.state.heartRate).toBe("connected");
    expect(
      ride.state.phase === "paused" || ride.state.phase === "waiting",
    ).toBe(true);
  });
});
