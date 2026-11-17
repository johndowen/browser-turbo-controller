import {
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
} from "@turbo/core";
import { describe, expect, it } from "vitest";
import { createSimulation } from "./RideScreen.js";
import { rideStrap } from "./rideStrap.js";

function ridden(strap: ReturnType<typeof rideStrap>) {
  const sim = createSimulation();
  const started = Ride.start({
    name: "T",
    text: "Warmup\n- 5m 50%",
    ftp: 200,
    riderWeight: 75,
    turbo: sim.turbo,
    heartRateStrap: strap,
    powerMeter: null,
    clock: sim.clock,
    file: memoryRideFileStore().file("r"),
  });
  if (!started.ok) throw new Error(started.message);
  sim.turbo.setPower(150);
  for (let i = 0; i < 20; i++) {
    sim.skip(1000);
    started.ride.tick();
  }
  return started.ride;
}

describe("Ride strap choice", () => {
  it("uses no strap when none is paired and the simulator was not chosen", () => {
    expect(rideStrap(null, false, createSimulation().strap)).toBeNull();
  });

  it("uses the real strap when paired, even if the simulator was chosen", () => {
    const real = simulatedHeartRateStrap(130);
    expect(rideStrap(real, true, createSimulation().strap)).toBe(real);
    expect(rideStrap(real, false, createSimulation().strap)).toBe(real);
  });

  it("uses the simulated strap only when the Rider chose the simulator", () => {
    const sim = createSimulation();
    expect(rideStrap(null, true, sim.strap)).toBe(sim.strap);
  });

  it("a Ride with no strap shows no strap and records no heart rate", () => {
    const ride = ridden(rideStrap(null, false, createSimulation().strap));
    expect(ride.state.heartRate).toBe("none");
    for (const s of ride.state.samples) expect(s.heartRate ?? null).toBeNull();
  });

  it("a Ride with a strap that drops and reconnects records its heart rate", () => {
    const real = simulatedHeartRateStrap(130);
    const ride = ridden(rideStrap(real, false, createSimulation().strap));
    expect(ride.state.heartRate).toBe("connected");
    real.drop();
    ride.tick();
    expect(ride.state.heartRate).toBe("dropped");
    real.reconnect();
    expect(ride.pairHeartRateStrap(real).ok).toBe(true);
    expect(ride.state.heartRate).toBe("connected");
    expect(real.reading().heartRate).toBe(130);
  });
});
