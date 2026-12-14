import { describe, expect, it } from "vitest";
import {
  memoryRideFile,
  type Reading,
  Ride,
  simulatedPowerMeter,
  simulatedTurbo,
  type Turbo,
} from "./index.js";

const TEXT = "Short\n-1m 100%";

function fakeTurbo(read: () => Reading): Turbo {
  return {
    name: "Fake",
    connected: true,
    reading: read,
    onConnectionChange: () => () => undefined,
    setTargetPower: () => undefined,
  };
}

function setup(turbo: Turbo, meter = false) {
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const r = Ride.start({
    name: "Short",
    text: TEXT,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    powerMeter: meter ? simulatedPowerMeter(250) : null,
    clock: { now: () => now },
    file,
  });
  if (!r.ok) throw new Error(r.message);
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      r.ride.tick();
    }
  };
  return { ride: r.ride, run, file };
}

const reading = (cadence: number | null, power: number | null): Reading => ({
  cadence,
  power,
  heartRate: null,
});

describe("1342-S1 cadence 0 for 5 seconds pauses whatever the power", () => {
  for (const power of [200, null]) {
    it(`1342-S1 riding, cadence 0 with power ${power} pauses after the 6th tick and resumes on cadence`, () => {
      let r: Reading = reading(90, 150);
      const { ride, run, file } = setup(
        fakeTurbo(() => r),
        true,
      );
      run(2);
      expect(ride.state.phase).toBe("riding");
      r = reading(0, power);
      run(5);
      expect(ride.state.phase).toBe("riding");
      const before = file.lines();
      run(1);
      expect(ride.state.phase).toBe("paused");
      expect(ride.state.pauseReason).toBe("stopped-pedalling");
      expect(file.lines().slice(0, before.length)).toEqual(before);
      expect(file.lines().filter((l) => l.includes('"pause"'))).toHaveLength(1);
      r = reading(60, 0);
      run(1);
      expect(ride.state.phase).toBe("riding");
    });
  }

  it("1342-S1 a 4-tick cadence-0 run records no pause and a new run restarts the count", () => {
    let r: Reading = reading(90, 150);
    const { ride, run, file } = setup(fakeTurbo(() => r));
    run(2);
    r = reading(0, 150);
    run(4);
    r = reading(90, 150);
    run(1);
    r = reading(0, 150);
    run(5);
    expect(ride.state.phase).toBe("riding");
    expect(file.lines().some((l) => l.includes('"pause"'))).toBe(false);
    run(1);
    expect(ride.state.phase).toBe("paused");
  });

  it("1342-S1 cool-down with cadence 0 and power 150 pauses and resumes to cool-down", () => {
    let r: Reading = reading(90, 150);
    const { ride, run } = setup(fakeTurbo(() => r));
    run(70);
    expect(ride.state.phase).toBe("cooldown");
    r = reading(0, 150);
    run(6);
    expect(ride.state.pauseReason).toBe("stopped-pedalling");
    r = reading(90, 0);
    run(1);
    expect(ride.state.phase).toBe("cooldown");
  });

  it("1342-S1 a Rider pause is not resumed by cadence", () => {
    const { ride, run } = setup(fakeTurbo(() => reading(90, 150)));
    run(2);
    ride.pause();
    run(3);
    expect(ride.state.phase).toBe("paused");
  });
});

describe("1342-S2 cadence starts the Ride and null cadence falls back to power", () => {
  it("1342-S2 A: cadence above 0 starts at power 5", () => {
    const turbo = simulatedTurbo();
    turbo.setPedalling(true);
    turbo.setPower(5);
    const { ride, run, file } = setup(turbo);
    run(1);
    expect(ride.state.phase).toBe("riding");
    expect(file.lines().some((l) => l.includes('"pedal"'))).toBe(true);
  });

  it("1342-S2 B: cadence 0 with power 150 never starts", () => {
    const turbo = simulatedTurbo({ cadence: 0 });
    turbo.setPedalling(true);
    turbo.setPower(150);
    const { ride, run, file } = setup(turbo);
    run(10);
    expect(ride.state.phase).toBe("waiting");
    expect(file.lines().some((l) => l.includes('"pedal"'))).toBe(false);
  });

  it("1342-S2 C: null cadence starts only above the power threshold", () => {
    let r: Reading = reading(null, 5);
    const { ride, run } = setup(fakeTurbo(() => r));
    run(3);
    expect(ride.state.phase).toBe("waiting");
    r = reading(null, 21);
    run(1);
    expect(ride.state.phase).toBe("riding");
  });

  it("1342-S2 D: null cadence pauses after 5 s of low power and resumes above 20 W", () => {
    let r: Reading = reading(null, 150);
    const { ride, run } = setup(fakeTurbo(() => r));
    run(2);
    expect(ride.state.phase).toBe("riding");
    r = reading(null, 20);
    run(5);
    expect(ride.state.phase).toBe("riding");
    run(1);
    expect(ride.state.pauseReason).toBe("stopped-pedalling");
    r = reading(null, 21);
    run(1);
    expect(ride.state.phase).toBe("riding");
  });

  it("1342-S2 D: with a power meter the meter's power is used in the fallback", () => {
    const { ride, run } = setup(
      fakeTurbo(() => reading(null, 0)),
      true,
    );
    run(10);
    expect(ride.state.phase).toBe("riding");
  });

  it("1342-S2 mixed cadence-0 and null low-power ticks share one count, a pedalling tick resets it", () => {
    let r: Reading = reading(90, 150);
    const { ride, run } = setup(fakeTurbo(() => r));
    run(2);
    for (let i = 0; i < 5; i++) {
      r = i % 2 ? reading(null, 0) : reading(0, 150);
      run(1);
    }
    expect(ride.state.phase).toBe("riding");
    r = reading(null, 21);
    run(1);
    r = reading(0, 150);
    run(5);
    expect(ride.state.phase).toBe("riding");
    r = reading(null, 0);
    run(1);
    expect(ride.state.phase).toBe("paused");
  });
});
