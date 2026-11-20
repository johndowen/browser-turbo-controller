import { describe, expect, it } from "vitest";
import {
  holdSettleSecondsLeft,
  holdSettlingText,
  memoryRideFile,
  Ride,
  remoteStatus,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

function ride(text = "Base\n-20m Z2 HR\n-5m 60%") {
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(130);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "Settle",
    text,
    ftp: 200,
    thresholdHeartRate: 170,
    turbo,
    heartRateStrap: strap,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  run(1);
  return { ride: result.ride, strap, run };
}

describe("the heart-rate hold settling", () => {
  it("settling message shows the time left, counting down", () => {
    const { ride: r, run } = ride();
    const first = holdSettleSecondsLeft(r.state);
    run(10);
    expect(holdSettleSecondsLeft(r.state)).toBe(first - 10);
    expect(holdSettlingText(42)).toBe(
      "Settling · 0:42 · power holds while heart rate catches up",
    );
  });

  it("settling shows during the wait, even in its last 30 seconds", () => {
    const { ride: r, run } = ride();
    run(40);
    expect(holdSettleSecondsLeft(r.state)).toBeGreaterThan(0);
  });

  it("settling message is gone once the wait ends", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(147);
    run(70);
    expect(holdSettleSecondsLeft(r.state)).toBe(0);
  });

  it("settling message is not shown during a power Step", () => {
    const { ride: r } = ride("Power\n-10m 60%");
    expect(holdSettleSecondsLeft(r.state)).toBe(0);
  });

  it("a new Rider on a first Heart-rate Step sees the hold settling for one minute", () => {
    const { ride: r, run } = ride();
    expect(holdSettleSecondsLeft(r.state)).toBeGreaterThan(50);
    run(30);
    expect(holdSettleSecondsLeft(r.state)).toBeGreaterThan(0);
    expect(holdSettleSecondsLeft(r.state)).toBeLessThan(40);
  });

  it("a returning Rider who Pauses and rides on sees the hold settling again for one minute", () => {
    const { ride: r, strap, run } = ride();
    strap.setHeartRate(147);
    run(70);
    expect(holdSettleSecondsLeft(r.state)).toBe(0);
    r.pause();
    r.resume();
    run(1);
    expect(holdSettleSecondsLeft(r.state)).toBeGreaterThan(50);
  });

  it("the Remote shows the time left in the wait", () => {
    const { ride: r, run } = ride();
    run(20);
    expect(remoteStatus(r).ride?.holdSettleSeconds).toBe(
      holdSettleSecondsLeft(r.state),
    );
    expect(remoteStatus(r).ride?.holdSettleSeconds).toBeGreaterThan(0);
  });
});
