// The Remote driving a Ride, through abstract inputs only.
import { describe, expect, it } from "vitest";
import {
  createRemote,
  type GamepadSnapshot,
  MAX_INTENSITY_ADJUSTMENT,
  memoryRideFile,
  Ride,
  rideRemote,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Main
-10m 100%`;

function riding() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "T",
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const ride = result.ride;
  turbo.setPedalling(true);
  for (let i = 0; i < 3; i++) {
    now += 1000;
    ride.tick();
  }
  const types = () =>
    file.lines().map((l) => (JSON.parse(l) as { type: string }).type);
  return { ride, remote: rideRemote(ride), types, file };
}

describe("Remote during a Ride", () => {
  it("Start pauses and resumes the Ride", () => {
    const { ride, remote } = riding();
    expect(remote.handle("start", false)?.ok).toBe(true);
    expect(ride.state.phase).toBe("paused");
    expect(remote.handle("start", false)?.ok).toBe(true);
    expect(ride.state.phase).toBe("riding");
  });

  it("up/down and next/previous each change Intensity by 1% and log it", () => {
    const { ride, remote, types } = riding();
    remote.handle("up", false);
    remote.handle("next", false);
    remote.handle("down", false);
    remote.handle("previous", false);
    remote.handle("previous", false);
    expect(ride.state.adjustment).toBe(-1);
    expect(types().filter((t) => t === "adjust")).toHaveLength(5);
  });

  it("does not apply a held direction's auto-repeats", () => {
    const { ride, remote } = riding();
    remote.handle("up", false);
    remote.handle("up", true);
    remote.handle("up", true);
    expect(ride.state.adjustment).toBe(1);
  });

  it("stops at the limit and says so", () => {
    const { ride, remote } = riding();
    for (let i = 0; i < MAX_INTENSITY_ADJUSTMENT; i++)
      remote.handle("up", false);
    const over = remote.handle("up", false);
    expect(over).toMatchObject({ ok: false });
    expect(ride.state.adjustment).toBe(MAX_INTENSITY_ADJUSTMENT);
  });

  it("adjusts while Paused", () => {
    const { ride, remote } = riding();
    remote.handle("start", false);
    remote.handle("down", false);
    expect(ride.state.adjustment).toBe(-1);
    expect(ride.state.phase).toBe("paused");
  });

  it("does nothing harmful once finished, and ignores other inputs", () => {
    const { ride, remote, file } = riding();
    expect(ride.finish().ok).toBe(true);
    const before = file.lines().length;
    expect(remote.handle("start", false)?.ok).toBe(false);
    expect(remote.handle("up", false)?.ok).toBe(false);
    expect(file.lines()).toHaveLength(before);
    expect(remote.handle("select", false)).toBeNull();
    expect(remote.handle("left", false)).toBeNull();
  });

  it("works from raw gamepad presses: a held d-pad up applies once per press", () => {
    const { ride, remote } = riding();
    const pad = createRemote();
    const idle: GamepadSnapshot = {
      axes: [0, 0],
      buttons: Array(17).fill(false),
    };
    const up: GamepadSnapshot = {
      axes: [0, 0],
      buttons: idle.buttons.map((_, i) => i === 12),
    };
    for (let t = 0; t < 2000; t += 16)
      for (const p of pad.pollPresses(up, t)) remote.handle(p.input, p.repeat);
    expect(ride.state.adjustment).toBe(1);
  });
});
