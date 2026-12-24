import { describe, expect, it } from "vitest";
import * as m from "./rideMatch.js";

const t = new Date(2026, 5, 1, 9, 0, 0).getTime();
const fp = (startedAt: number, extra = {}) => ({
  startedAt,
  durationSeconds: 3600,
  load: 50,
  loadSource: "power",
  laps: [600, 3000],
  ...extra,
});
const at = (d: number, h: number) => new Date(2026, 5, d, h, 0, 0).getTime();

describe("1856-S1 starts within 2 minutes are the same Ride", () => {
  it("1856-S1 same within the window, not one ms beyond", () => {
    expect(
      m.matchRides?.(
        { startedAt: t, durationSeconds: 3600, load: null },
        { startedAt: t + 120_000, durationSeconds: 600, load: null },
      ),
    ).toBe("same");
    expect(m.startsSameRide?.(t, t + 120_001)).toBe(false);
    expect(m.SAME_RIDE_WINDOW_MS).toBe(120000);
  });
});

describe("1856-S2 same day look-alikes are possible", () => {
  it("1856-S2 possible, then different on laps, load and day", () => {
    const a = fp(at(1, 9));
    expect(m.matchRides?.(a, fp(at(1, 15)))).toBe("possible");
    expect(m.matchRides?.(a, fp(at(1, 15), { laps: [600, 2000, 1000] }))).toBe(
      "different",
    );
    expect(m.matchRides?.(a, fp(at(1, 15), { load: 52 }))).toBe("different");
    expect(m.matchRides?.(a, fp(at(2, 15)))).toBe("different");
  });
});

describe("1856-S3 one module holds the matching", () => {
  it("1856-S3 outdoorStore defines none of it and three files import rideMatch", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (f: string) =>
      readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
    const store = read("outdoorStore.ts");
    for (const d of [
      "export const SAME_RIDE_WINDOW_MS",
      "export const startsSameRide",
      "export const isSameRide",
      "export interface RideFingerprint",
    ])
      expect(store).not.toContain(d);
    for (const f of ["outdoorStore.ts", "analysis.ts", "intervalsImport.ts"])
      expect(read(f)).toContain('from "./rideMatch.js"');
  });
});
