import { describe, expect, it } from "vitest";
import { hasHeartRateStep, mainZone } from "./index.js";

describe("Heart rate tag", () => {
  it("a Workout with a Heart-rate Step has the Heart rate tag", () => {
    expect(hasHeartRateStep("-10m 50%\n-30m Z2 HR")).toBe(true);
    expect(hasHeartRateStep("-30m 140bpm")).toBe(true);
  });

  it("a Workout with no Heart-rate Step has no Heart rate tag", () => {
    expect(hasHeartRateStep("-30m 65%")).toBe(false);
    expect(hasHeartRateStep("not a workout")).toBe(false);
  });

  it("Main Zone is unchanged by the Heart rate tag", () => {
    expect(mainZone("-30m Z2 HR")?.id).toBe(mainZone("-30m 65%")?.id);
  });
});
