import { describe, expect, it } from "vitest";
import {
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const startingTarget = (text: string): number => {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "Hold",
    text,
    ftp: 200,
    thresholdHeartRate: 180,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(130),
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  now += 1000;
  result.ride.tick();
  return turbo.commands[turbo.commands.length - 1] ?? 0;
};

describe("a Ride starts a Heart-rate Step at the scaled starting power", () => {
  it("The Ride starts a Heart-rate Step at the scaled starting power.", () => {
    const low = startingTarget("-70m 140bpm");
    expect(low).toBeGreaterThan(0);
    expect(startingTarget("-70m 150bpm")).toBeGreaterThan(low);
  });
});
