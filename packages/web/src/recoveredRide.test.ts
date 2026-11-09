import {
  connectedDevices,
  memoryRideFile,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createSimulation } from "./RideScreen.js";
import { adoptConnectedTurbo, recoveredStatus } from "./recoveredRide.js";

function recovered() {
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
  // Crash: all in-memory state is discarded and rebuilt from the Ride File.
  const result = Ride.recover({
    file: memoryRideFile(file.lines()),
    clock: sim.clock,
  });
  if (!result.ok) throw new Error(result.message);
  return result.ride;
}

describe("recovering a crashed Ride", () => {
  it("takes the connected Turbo and stays Paused until Resume", () => {
    const ride = recovered();
    const devices = connectedDevices();
    devices.pairTurbo(simulatedTurbo());
    adoptConnectedTurbo(ride, devices);
    expect(ride.state.turbo).toBe("connected");
    expect(ride.state.phase).toBe("paused");
    expect(recoveredStatus(ride.state).needsDevices).toBe(false);
    expect(ride.resume().ok).toBe(true);
    expect(ride.state.phase).not.toBe("paused");
  });

  it("says no Turbo is connected and links to Devices when none is", () => {
    const ride = recovered();
    adoptConnectedTurbo(ride, connectedDevices());
    expect(ride.state.turbo).not.toBe("connected");
    const status = recoveredStatus(ride.state);
    expect(status.text).toContain("No Turbo is connected");
    expect(status.needsDevices).toBe(true);
  });
});
