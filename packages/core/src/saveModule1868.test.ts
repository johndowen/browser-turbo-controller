import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sm from "./saveModule.js";

describe("1868", () => {
  it("1868-S3 the tries", () => {
    expect(sm.MAX_TRIES).toBe(3);
    expect(sm.triesLeft(2)).toBe(true);
    expect(sm.triesLeft(3)).toBe(false);
  });
  it("1868-S4 settingsSync and rideDebrief use the save module", () => {
    const sync = readFileSync(
      new URL("./settingsSync.ts", import.meta.url),
      "utf8",
    );
    const debrief = readFileSync(
      new URL("../../server/api/_lib/rideDebrief.ts", import.meta.url),
      "utf8",
    );
    expect(sync).not.toContain("backoffMs");
    expect(debrief).not.toContain("MAX_ATTEMPTS");
    expect(debrief).toMatch(/triesLeft,?[\s\S]*from "@turbo\/core"/);
  });
});

describe("1980-S4 the retry is gone", () => {
  it("1980-S4 RideDebrief and the module keep no retry", () => {
    const src = readFileSync(
      new URL("../../web/src/RideDebrief.tsx", import.meta.url),
      "utf8",
    );
    expect(src).not.toContain("saveWithTries");
    expect(src).not.toContain("realWait");
    const names = Object.keys(sm);
    expect(names).toContain("MAX_TRIES");
    expect(names).toContain("triesLeft");
    expect(names).not.toContain("saveWithTries");
    expect(names).not.toContain("backoffMs");
  });
});
