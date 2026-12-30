import { readFileSync } from "node:fs";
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

describe("2290-S2 the steps list keeps its numbers inside", () => {
  it("2290-S2 .preride-steps has list-style-position inside and still scrolls", () => {
    const css = readFileSync(new URL("./preRide.css", import.meta.url), "utf8");
    const rule = /\.preride-steps\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toContain("list-style-position: inside;");
    expect(rule).toContain("overflow-y: auto;");
    expect(rule).toContain("overscroll-behavior: contain;");
  });
});
