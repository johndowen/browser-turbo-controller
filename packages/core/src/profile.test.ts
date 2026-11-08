import { describe, expect, it } from "vitest";
import { type RiderEntry, validateRider } from "./profile.js";

const TODAY = "2026-11-07";
const check = (entry: RiderEntry) => validateRider(entry, TODAY);
const failsOn = (entry: RiderEntry) => {
  const r = check(entry);
  return r.ok ? [] : r.errors.map((e) => e.field);
};

describe("validateRider", () => {
  it("accepts an empty entry and stores nothing", () => {
    expect(check({})).toEqual({ ok: true, values: {} });
    expect(check({ ftp: " ", weight: "", thresholdHeartRate: "" })).toEqual({
      ok: true,
      values: {},
    });
  });

  it("accepts a full entry", () => {
    expect(
      check({
        ftp: "250",
        weight: "72.5",
        thresholdHeartRate: "170",
        startingFitness: "55",
        startingFatigue: "60.5",
        startingAsOf: "2026-11-01",
      }),
    ).toEqual({
      ok: true,
      values: {
        ftp: 250,
        weight: 72.5,
        thresholdHeartRate: 170,
        startingForm: { fitness: 55, fatigue: 60.5, asOf: "2026-11-01" },
      },
    });
  });

  it.each([
    ["ftp", "50", "49", "600", "601"],
    ["weight", "30", "29.9", "200", "200.1"],
    ["thresholdHeartRate", "80", "79", "230", "231"],
    ["startingFitness", "0", "-1", "300", "300.1"],
    ["startingFatigue", "0", "-0.1", "300", "301"],
  ] as const)(
    "%s: both range edges accepted, just outside refused",
    (field, min, below, max, above) => {
      const other =
        field === "startingFitness"
          ? { startingFatigue: "10" }
          : field === "startingFatigue"
            ? { startingFitness: "10" }
            : {};
      expect(failsOn({ [field]: min, ...other })).toEqual([]);
      expect(failsOn({ [field]: max, ...other })).toEqual([]);
      expect(failsOn({ [field]: below, ...other })).toEqual([field]);
      expect(failsOn({ [field]: above, ...other })).toEqual([field]);
    },
  );

  it.each(["abc", "12abc", "1e2", "NaN", "Infinity"])(
    "refuses %s as a number",
    (text) => {
      expect(failsOn({ ftp: text })).toEqual(["ftp"]);
    },
  );

  it("requires whole watts and beats per minute", () => {
    expect(failsOn({ ftp: "250.5" })).toEqual(["ftp"]);
    expect(failsOn({ thresholdHeartRate: "170.5" })).toEqual([
      "thresholdHeartRate",
    ]);
  });

  it("gives a reason with the range", () => {
    const r = check({ ftp: "700" });
    expect(r.ok ? "" : r.errors[0]?.message).toBe(
      "FTP must be a whole number between 50 and 600 W",
    );
  });

  it("reports every problem, and stores nothing when any is invalid", () => {
    const r = check({ ftp: "250", weight: "5", thresholdHeartRate: "300" });
    expect(r).toEqual({
      ok: false,
      errors: [
        expect.objectContaining({ field: "weight" }),
        expect.objectContaining({ field: "thresholdHeartRate" }),
      ],
    });
  });

  describe("starting Fitness and Fatigue", () => {
    it("needs both or neither", () => {
      expect(failsOn({ startingFitness: "50" })).toEqual(["startingFatigue"]);
      expect(failsOn({ startingFatigue: "50" })).toEqual(["startingFitness"]);
    });

    it("defaults the date to today", () => {
      const r = check({ startingFitness: "50", startingFatigue: "40" });
      expect(r).toEqual({
        ok: true,
        values: { startingForm: { fitness: 50, fatigue: 40, asOf: TODAY } },
      });
    });

    it("keeps the typed date when no values are entered, without storing it", () => {
      expect(check({ startingAsOf: "2026-01-01" })).toEqual({
        ok: true,
        values: {},
      });
    });

    it.each([
      "2026-02-30",
      "2026-13-01",
      "07/11/2026",
      "2026-1-1",
      "yesterday",
      "2025-02-29",
    ])("refuses the date %s", (date) => {
      expect(
        failsOn({
          startingFitness: "50",
          startingFatigue: "40",
          startingAsOf: date,
        }),
      ).toEqual(["startingAsOf"]);
    });

    it("accepts a leap day and today, refuses tomorrow", () => {
      expect(failsOn({ startingAsOf: "2024-02-29" })).toEqual([]);
      expect(failsOn({ startingAsOf: TODAY })).toEqual([]);
      expect(failsOn({ startingAsOf: "2026-11-08" })).toEqual(["startingAsOf"]);
    });
  });
});
