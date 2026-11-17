import { describe, expect, it } from "vitest";
import { powerBests, type RideBests, rideBests } from "./index.js";

const burst = (start: number, watts: number[]) =>
  watts.map((power, i) => ({ ts: start + i * 1000, power }));

describe("rideBests", () => {
  it("finds the highest average over a continuous window of each length", () => {
    const watts = [
      ...Array(200).fill(100),
      ...Array(60).fill(300),
      ...Array(200).fill(100),
    ];
    const [s5, m1, m5, m20] = rideBests(burst(0, watts));
    expect(s5).toBe(300);
    expect(m1).toBe(300);
    expect(m5).toBeCloseTo((60 * 300 + 240 * 100) / 300);
    expect(m20).toBeNull();
  });

  it("is broken by a pause, so separate bursts never add up", () => {
    const samples = [
      ...burst(0, Array(3).fill(400)),
      ...burst(60_000, Array(3).fill(400)),
    ];
    expect(rideBests(samples)[0]).toBeNull();
  });

  it("gives no best for a Ride shorter than the duration", () => {
    expect(rideBests(burst(0, Array(59).fill(200)))[1]).toBeNull();
    expect(rideBests(burst(0, Array(60).fill(200)))[1]).toBe(200);
  });
});

describe("powerBests", () => {
  const day = (d: number) => new Date(2030, 0, d, 8).getTime();
  const rides: RideBests[] = [
    { id: "a", startedAt: day(1), bests: [300, null, null, null] },
    { id: "b", startedAt: day(5), bests: [300, 200, null, null] },
    { id: "c", startedAt: day(9), bests: [250, null, null, null] },
  ];
  it("shows the most recent Ride on a tie and nothing made up", () => {
    const r = powerBests(rides, null);
    expect(r[0]?.best?.rideId).toBe("b");
    expect(r[2]?.best).toBeNull();
  });
  it("follows the range", () => {
    expect(powerBests(rides, "2030-01-06")[0]?.best?.rideId).toBe("c");
    expect(powerBests(rides, "2030-01-06")[1]?.best).toBeNull();
  });
});
