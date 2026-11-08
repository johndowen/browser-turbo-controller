import { simulatedTurbo } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { startBlocker } from "./PreRide.js";

describe("Start Ride availability", () => {
  it("is blocked with a stated reason until a Turbo is paired or simulated", () => {
    expect(startBlocker(null, false)).toMatch(/Turbo/);
  });
  it("is available with a real Turbo", () => {
    expect(startBlocker(simulatedTurbo(), false)).toBeNull();
  });
  it("is available once the simulated Turbo is chosen", () => {
    expect(startBlocker(null, true)).toBeNull();
  });
});
