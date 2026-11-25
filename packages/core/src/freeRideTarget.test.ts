import { describe, expect, it } from "vitest";
import { foldRideFile, memoryRideFile, Ride, simulatedTurbo } from "./index.js";

function rode() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Short",
    text: "Short\n-1m 100%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      ride.tick();
    }
  };
  run(1);
  return { ride, turbo, run, file };
}

const lastCommand = (turbo: ReturnType<typeof simulatedTurbo>) =>
  turbo.commands[turbo.commands.length - 1];

describe("free-ride target after the Workout", () => {
  it("raises the target well above 25% of 50 W and sends it to the Turbo", () => {
    const { ride, turbo, run } = rode();
    run(70);
    expect(ride.state.phase).toBe("cooldown");
    expect(ride.target).toBe(50);
    for (let i = 0; i < 5; i++) expect(ride.adjustFreeRide(50).ok).toBe(true);
    expect(ride.target).toBe(300);
    expect(lastCommand(turbo)).toBe(300);
  });

  it("is clamped between 0 and what the Turbo accepts", () => {
    const { ride, run } = rode();
    run(70);
    ride.setFreeRideTarget(-40);
    expect(ride.target).toBe(0);
    ride.setFreeRideTarget(1e9);
    expect(ride.target).toBe(32767);
  });

  it("survives Pause and Resume and does not reset to 50 W", () => {
    const { ride, turbo, run } = rode();
    run(70);
    ride.setFreeRideTarget(250);
    ride.pause();
    expect(ride.setFreeRideTarget(260).ok).toBe(true);
    ride.resume();
    expect(ride.target).toBe(260);
    expect(lastCommand(turbo)).toBe(260);
  });

  it("records the targeted power in the Ride File as appended lines", () => {
    const { ride, run, file } = rode();
    run(70);
    const before = [...file.lines()];
    ride.setFreeRideTarget(250);
    run(3);
    expect(file.lines().slice(0, before.length)).toEqual(before);
    const state = foldRideFile(file.lines());
    expect(state.samples.at(-1)?.target).toBe(250);
  });

  it("is refused during the planned Workout, where the 25% cap still applies", () => {
    const { ride, run } = rode();
    run(10);
    expect(ride.setFreeRideTarget(300).ok).toBe(false);
    for (let i = 0; i < 25; i++) expect(ride.adjust(1).ok).toBe(true);
    expect(ride.adjust(1).ok).toBe(false);
    expect(ride.target).toBe(250);
  });
});
