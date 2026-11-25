import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  readStepCountdown,
  saveStepCountdown,
} from "./stepCountdownSetting.js";

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("Step countdown setting", () => {
  it("is on for a new Rider and off after the Rider turns it off, remembered across Rides", () => {
    const store = memory();
    expect(readStepCountdown(store)).toBe(true);
    saveStepCountdown(false, store);
    expect(readStepCountdown(store)).toBe(false);
    saveStepCountdown(true, store);
    expect(readStepCountdown(store)).toBe(true);
  });
  it("is shown on the Ride screen without a live region so the Voice Coach is not doubled", () => {
    const src = readFileSync(
      new URL("./RideScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toContain(`className="ride-step-countdown"`);
    expect(src).toContain(`aria-hidden="true"`);
  });
  it("turning the setting off hides it, applied immediately: saving announces it and the Ride screen listens", () => {
    const src = readFileSync(
      new URL("./RideScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toContain("addEventListener(STEP_COUNTDOWN_CHANGED");
    const setting = readFileSync(
      new URL("./stepCountdownSetting.ts", import.meta.url),
      "utf8",
    );
    expect(setting).toContain(
      "dispatchEvent(new Event(STEP_COUNTDOWN_CHANGED))",
    );
  });
});
