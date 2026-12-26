import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isSettingKey,
  SECRET_SETTINGS,
} from "../../packages/core/src/settingsSync.ts";
import { SETTING_KEYS } from "../../packages/server/api/_lib/settings.ts";
import { ACCOUNT_SETTINGS } from "../../packages/web/src/accountSettings.ts";

test("2074-S4 whatsNewSeen is an account setting and not a secret", () => {
  assert.equal(isSettingKey("whatsNewSeen"), true);
  assert.ok(!SECRET_SETTINGS.includes("whatsNewSeen"));
  assert.ok(SETTING_KEYS.includes("whatsNewSeen"));
  assert.ok(ACCOUNT_SETTINGS.includes("whatsNewSeen"));
});
