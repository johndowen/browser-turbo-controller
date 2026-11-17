import { describe, expect, it } from "vitest";
import {
  analyseText,
  estimatePlanLoad,
  mainZone,
  parseWorkout,
  parseWorkoutModel,
  planWorkout,
} from "./index.js";

const text = "Main\n-10m 170bpm";
const FTP = 325;

describe("reading a Workout with the Threshold Heart Rate", () => {
  it("the editor model refuses a bpm target at or above the Threshold Heart Rate, as the Ride does", () => {
    expect(parseWorkoutModel(text, 170).ok).toBe(false);
    expect(parseWorkout(text, 170).ok).toBe(false);
    expect(parseWorkoutModel(text, 180).ok).toBe(true);
  });

  it("the editor line shows the Zone 5 error", () => {
    const lines = analyseText(text, FTP, 170);
    expect(lines[1]?.error).toMatch(/Zone 5/);
  });

  it("the editor and the Ride start a bpm target at the same power", () => {
    const parsed = parseWorkout(text, 190);
    if (!parsed.ok) throw new Error("parse");
    const ride = planWorkout(parsed.workout, FTP).watts?.[0];
    const line = analyseText(text, FTP, 190)[1]?.readout?.power;
    expect(line).toContain(String(Math.round(ride ?? 0)));
  });

  it("with no Threshold Heart Rate a bpm target starts at 65% of FTP", () => {
    const line = analyseText(text, FTP, null)[1]?.readout?.power;
    expect(line).toContain(String(Math.round(FTP * 0.65)));
  });

  it("Main Zone reads the Threshold Heart Rate", () => {
    expect(mainZone(text, FTP, 170)).toBeNull();
    expect(mainZone(text, FTP, 190)).not.toBeNull();
  });

  it("Planned Workouts read the Threshold Heart Rate", () => {
    expect(estimatePlanLoad(text, FTP, 170)).toBeNull();
    expect(estimatePlanLoad(text, FTP, 190)).not.toBeNull();
  });

  it("Library cards read the Threshold Heart Rate", () => {
    expect(parseWorkout(text, 170).ok).toBe(false);
    expect(parseWorkout(text, 190).ok).toBe(true);
  });
});
