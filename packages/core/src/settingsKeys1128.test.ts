import { expect, it } from "vitest";
import { isSettingKey } from "./settingsSync.js";

it("1128-S2 the account Settings keys include the connections and nothing else is accepted", () => {
  expect(isSettingKey("spotifyTokens")).toBe(true);
  expect(isSettingKey("intervals")).toBe(true);
  expect(isSettingKey("turbo-theme")).toBe(false);
});

it("1563-S2 seasonPlan is an account Setting and not a secret", async () => {
  const m = await import("./settingsSync.js");
  expect(m.isSettingKey("seasonPlan")).toBe(true);
  expect(m.SECRET_SETTINGS.map(String).includes("seasonPlan")).toBe(false);
});

it("1757-S1 seasonPlanAsked is an account Setting and not a secret", async () => {
  const m = await import("./settingsSync.js");
  expect(m.isSettingKey("seasonPlanAsked")).toBe(true);
  expect(m.SECRET_SETTINGS.map(String).includes("seasonPlanAsked")).toBe(false);
});

it("1855-S1 rideDebrief is a setting and not a secret", async () => {
  const debriefKey: string = "rideDebrief";
  const m = await import("./settingsSync.js");
  expect(m.isSettingKey("rideDebrief")).toBe(true);
  expect(m.SECRET_SETTINGS.some((k) => k === debriefKey)).toBe(false);
});
