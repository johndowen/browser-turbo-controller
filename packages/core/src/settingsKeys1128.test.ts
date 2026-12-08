import { expect, it } from "vitest";
import { isSettingKey } from "./settingsSync.js";

it("1128-S2 the account Settings keys include the connections and nothing else is accepted", () => {
  expect(isSettingKey("spotifyTokens")).toBe(true);
  expect(isSettingKey("intervals")).toBe(true);
  expect(isSettingKey("turbo-theme")).toBe(false);
});
