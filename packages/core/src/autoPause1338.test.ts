import { describe, expect, it } from "vitest";
import {
  foldRideFile,
  memoryRideFile,
  Ride,
  simulatedPowerMeter,
  simulatedTurbo,
} from "./index.js";

const TEXT = "Short\n-1m 100%";

function rode(options: { meter?: boolean } = {}) {
  const turbo = simulatedTurbo();
  const meter = options.meter ? simulatedPowerMeter(150) : null;
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Short",
    text: TEXT,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    powerMeter: meter,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  turbo.setPedalling(true);
  turbo.setPower(150);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      ride.tick();
    }
  };
  run(2);
  return { ride, turbo, meter, run, file };
}

const lastCommand = (t: ReturnType<typeof simulatedTurbo>) =>
  t.commands[t.commands.length - 1];
const kinds = (file: ReturnType<typeof memoryRideFile>) =>
  file.lines().map((l) => String(JSON.parse(l).type));

describe("1338-S1 stopping pedalling for 5 seconds pauses the Ride", () => {
  it("1338-S1 during the Workout, power at 0 W for 5 seconds pauses with 'stopped-pedalling'", () => {
    const { ride, turbo, run, file } = rode();
    expect(ride.state.phase).toBe("riding");
    turbo.setPedalling(false);
    run(5);
    expect(ride.state.phase).toBe("riding");
    run(1);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.pauseReason).toBe("stopped-pedalling");
    expect(lastCommand(turbo)).toBe(50);
    expect(kinds(file).filter((k) => k === "pause")).toHaveLength(1);
    expect(foldRideFile(file.lines()).pauses.at(-1)?.reason).toBe(
      "stopped-pedalling",
    );
  });

  it("1338-S1 in cool-down, a null power reading for 5 seconds pauses", () => {
    const { ride, turbo, run } = rode();
    run(70);
    expect(ride.state.phase).toBe("cooldown");
    turbo.setPower(null);
    turbo.setPedalling(false);
    run(6);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.pauseReason).toBe("stopped-pedalling");
  });

  it("1338-S1 a power meter at or below 20 W pauses", () => {
    const { ride, turbo, meter, run } = rode({ meter: true });
    meter?.setPower(250);
    turbo.setPedalling(false);
    run(6);
    expect(ride.state.pauseReason).toBe("stopped-pedalling");
  });

  it("1338-S1 a 4-second dip records no pause and the next drop starts a new count", () => {
    const { ride, turbo, run } = rode();
    turbo.setPedalling(false);
    run(4);
    turbo.setPedalling(true);
    run(1);
    turbo.setPedalling(false);
    run(5);
    expect(ride.state.phase).toBe("riding");
    run(1);
    expect(ride.state.phase).toBe("paused");
  });

  it("1338-S1 a Ride in the waiting phase never records this pause", () => {
    const turbo = simulatedTurbo();
    let now = 1_700_000_000_000;
    const r = Ride.start({
      name: "Short",
      text: TEXT,
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!r.ok) throw new Error(r.message);
    for (let i = 0; i < 10; i++) {
      now += 1000;
      r.ride.tick();
    }
    expect(r.ride.state.phase).toBe("waiting");
    expect(r.ride.state.pauseReason).toBeNull();
  });
});

describe("1338-S2 pedalling again resumes only a stopped-pedalling pause", () => {
  it("1338-S2 resumes to riding with one plain resume line", () => {
    const { ride, turbo, run, file } = rode();
    turbo.setPedalling(false);
    run(6);
    const before = file.lines().length;
    turbo.setPedalling(true);
    run(1);
    expect(ride.state.phase).toBe("riding");
    const added = file.lines().slice(before);
    expect(added.map((l) => JSON.parse(l))).toContainEqual(
      expect.objectContaining({ type: "resume" }),
    );
    expect(added.filter((l) => l.includes('"resume"'))).toHaveLength(1);
    const gap = foldRideFile(file.lines()).pauses.at(-1);
    expect(gap?.to).not.toBeNull();
    expect(gap?.reason).toBe("stopped-pedalling");
  });

  it("1338-S2 in cool-down it returns to cool-down", () => {
    const { ride, turbo, run } = rode();
    run(70);
    turbo.setPedalling(false);
    run(6);
    turbo.setPedalling(true);
    run(1);
    expect(ride.state.phase).toBe("cooldown");
  });

  it("1338-S2 a Rider pause does not resume when the Rider pedals", () => {
    const { ride, run, file } = rode();
    ride.pause();
    const before = file.lines().length;
    run(3);
    expect(ride.state.phase).toBe("paused");
    expect(file.lines().length).toBe(before);
  });

  it("1338-S2 a Turbo drop during the pause waits for the Turbo to return", () => {
    const { ride, turbo, run } = rode();
    turbo.setPedalling(false);
    run(6);
    turbo.drop();
    turbo.setPedalling(true);
    run(3);
    expect(ride.state.phase).toBe("paused");
    turbo.reconnect();
    run(1);
    expect(ride.state.phase).toBe("riding");
  });

  it("1338-S2 a Turbo-disconnected pause stays paused once the Turbo is back", () => {
    const { ride, turbo, run } = rode();
    turbo.drop();
    turbo.setPedalling(false);
    turbo.reconnect();
    run(3);
    expect(ride.state.pauseReason).toBe("turbo-disconnected");
    expect(ride.state.phase).toBe("paused");
  });
});

describe("2395 a Turbo drop carries on by itself", () => {
  const afterReturn = (file: ReturnType<typeof memoryRideFile>) => {
    const k = kinds(file);
    return k.slice(k.lastIndexOf("turbo-return") + 1);
  };

  it("2395-S1 the Ride resumes once the Turbo is back and the Rider pedals", () => {
    const a = rode();
    a.run(10);
    a.turbo.drop();
    a.turbo.reconnect();
    a.run(1);
    expect(a.ride.state.phase).toBe("riding");
    expect(a.ride.state.pauseReason).toBeNull();
    expect(lastCommand(a.turbo)).toBe(200);
    expect(afterReturn(a.file).filter((k) => k === "resume")).toHaveLength(1);
    const p = foldRideFile(a.file.lines()).pauses.at(-1);
    expect(p?.reason).toBe("turbo-disconnected");
    expect(p?.to).not.toBeNull();
    const b = rode();
    b.run(70);
    b.turbo.drop();
    b.turbo.reconnect();
    b.run(1);
    expect(b.ride.state.phase).toBe("cooldown");
    expect(b.ride.state.pauseReason).toBeNull();
  });

  it("2395-S2 the Ride waits for pedalling after the Turbo is back", () => {
    const { ride, turbo, run, file } = rode();
    run(10);
    turbo.drop();
    turbo.setPedalling(false);
    turbo.reconnect();
    run(3);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.pauseReason).toBe("turbo-disconnected");
    expect(afterReturn(file)).not.toContain("resume");
    turbo.setPedalling(true);
    run(1);
    expect(ride.state.phase).toBe("riding");
    expect(lastCommand(turbo)).toBe(200);
  });

  it("2395-S5 a Rider pause stays paused through a Turbo drop while pedalling", () => {
    const { ride, turbo, run, file } = rode();
    run(10);
    ride.pause();
    turbo.drop();
    turbo.reconnect();
    run(3);
    expect(ride.state.phase).toBe("paused");
    expect(ride.state.pauseReason).toBe("rider");
    expect(afterReturn(file)).not.toContain("resume");
  });
});
