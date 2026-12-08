import { expect, it } from "vitest";
import {
  applySettingsToProfile,
  changedSettings,
  isSettingKey,
  settingsOfProfile,
} from "./settingsSync.js";

const form = { fitness: 40, fatigue: 50, asOf: "2026-01-01" };

it("1128-S2 Settings map to and from the Rider profile, and a bad value clears the field", () => {
  const profile = applySettingsToProfile(null, {
    ftp: 250,
    wPrime: 20000,
    riderWeight: 70,
    thresholdHeartRate: 170,
    startingForm: form,
    builderMode: "text",
    intervals: { athleteId: "i1", apiKey: "k" },
  });
  expect(settingsOfProfile(profile)).toEqual({
    ftp: 250,
    wPrime: 20000,
    riderWeight: 70,
    thresholdHeartRate: 170,
    startingForm: form,
    builderMode: "text",
    intervals: { athleteId: "i1", apiKey: "k" },
  });
  expect(settingsOfProfile(null)).toEqual({});
  expect([isSettingKey("ftp"), isSettingKey("theme")]).toEqual([true, false]);
  const cleared = applySettingsToProfile(profile, {
    intervals: null,
    builderMode: "nope",
    startingForm: 3,
    ftp: "x",
  });
  expect(settingsOfProfile(cleared)).toEqual({
    wPrime: 20000,
    riderWeight: 70,
    thresholdHeartRate: 170,
  });
  expect(applySettingsToProfile(profile, {})).toEqual(profile);
  expect(
    changedSettings({ ftp: 1, wPrime: 2 }, { ftp: 1, riderWeight: 3 }),
  ).toEqual({ wPrime: null, riderWeight: 3 });
});
