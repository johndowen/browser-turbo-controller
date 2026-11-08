// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  calculate,
  dailyLoads,
  fitnessSeries,
  manualOutdoorLoad,
  outdoorLoad,
  type RideSummary,
} from "./index.js";

const hour = (w: number) => Array.from({ length: 3600 }, () => w);

describe("outdoorLoad", () => {
  it("uses power when present: an hour at FTP is Load 100", () => {
    const r = outdoorLoad(
      { watts: hour(200) },
      { ftp: 200, thresholdHeartRate: 170 },
    );
    expect(r.method).toBe("power");
    expect(r.load).toBeCloseTo(100, 6);
    expect(r.load).toBeCloseTo(calculate(hour(200), 200)!.load, 9);
  });

  it("prefers power over heart rate", () => {
    const r = outdoorLoad(
      { watts: hour(100), heartRates: hour(170) },
      { ftp: 200, thresholdHeartRate: 170 },
    );
    expect(r.method).toBe("power");
    expect(r.load).toBeCloseTo(25, 6);
  });

  it("estimates from heart rate against Threshold Heart Rate when there is no power", () => {
    const r = outdoorLoad(
      { heartRates: hour(85) },
      { ftp: 200, thresholdHeartRate: 170 },
    );
    expect(r.method).toBe("heart rate");
    expect(r.load).toBeCloseTo(25, 6);
  });

  it("falls back to heart rate when the power is all zero or FTP is not set", () => {
    expect(
      outdoorLoad(
        { watts: hour(0), heartRates: hour(170) },
        { ftp: 200, thresholdHeartRate: 170 },
      ).method,
    ).toBe("heart rate");
    expect(
      outdoorLoad(
        { watts: hour(200), heartRates: hour(170) },
        { thresholdHeartRate: 170 },
      ).method,
    ).toBe("heart rate");
  });

  it("has no Load, counted as zero, without usable data", () => {
    expect(
      outdoorLoad({}, { ftp: 200, thresholdHeartRate: 170 }),
    ).toMatchObject({ method: "none", load: 0 });
    expect(outdoorLoad({ heartRates: hour(150) }, { ftp: 200 })).toMatchObject({
      method: "none",
      load: 0,
    });
    expect(outdoorLoad({ watts: hour(200) }, {})).toMatchObject({
      method: "none",
      load: 0,
    });
  });

  it("records a manually entered Load as manual", () => {
    expect(
      manualOutdoorLoad(75, { ftp: 250, thresholdHeartRate: 168 }),
    ).toEqual({
      load: 75,
      method: "manual",
      ftp: 250,
      thresholdHeartRate: 168,
    });
  });

  it("stores the FTP and Threshold Heart Rate used, and a later change does not alter it", () => {
    const thresholds = { ftp: 200, thresholdHeartRate: 170 };
    const stored = outdoorLoad({ watts: hour(200) }, thresholds);
    expect(stored).toMatchObject({ ftp: 200, thresholdHeartRate: 170 });
    const before = JSON.stringify(stored);
    thresholds.ftp = 300;
    thresholds.thresholdHeartRate = 150;
    outdoorLoad({ watts: hour(200) }, thresholds);
    expect(JSON.stringify(stored)).toBe(before);
    expect(stored.load).toBeCloseTo(100, 6);
  });
});

describe("Outdoor Ride Loads in the Fitness series", () => {
  it("add up with Indoor Ride Loads on the same day", () => {
    const at = (h: number) => new Date(2026, 10, 1, h).getTime();
    const indoor: RideSummary = {
      id: "i",
      name: "r",
      startedAt: at(7),
      durationSeconds: 3600,
      load: 60,
      plannedLoad: null,
      outdoor: false,
      loadSource: "power",
      averagePower: null,
      averageHeartRate: null,
      distanceMeters: null,
      powerGraph: [],
    };
    const outdoor = {
      startedAt: at(17),
      load: outdoorLoad({ watts: hour(200) }, { ftp: 200 }),
    };
    const none = { startedAt: at(18), load: outdoorLoad({}, {}) };
    const loads = dailyLoads([indoor, outdoor, none]);
    expect(loads.get("2026-11-01")).toBeCloseTo(160, 6);
    const [day] = fitnessSeries({ loads, finalDay: "2026-11-01" });
    expect(day!.load).toBeCloseTo(160, 6);
    expect(day!.fitness).toBeCloseTo(160 * (1 - Math.exp(-1 / 42)), 6);
  });
});
