import { expect, it } from "vitest";
import * as account from "./accountSettings.js";

it("1128-S3 the Settings screen's account read and save stay available", () => {
  expect(typeof account.fetchAccountSettings).toBe("function");
  expect(typeof account.saveSettingOptions).toBe("function");
});
