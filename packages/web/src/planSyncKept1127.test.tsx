import { expect, it } from "vitest";
import { startSettingsSync } from "./settingsSync.js";

it("1127-S3 settings sync stays available beside the removed Plan sync", () => {
  expect(typeof startSettingsSync).toBe("function");
});
