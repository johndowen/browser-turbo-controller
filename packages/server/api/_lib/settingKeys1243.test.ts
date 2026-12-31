import assert from "node:assert/strict";
import { test } from "node:test";
import { SECRET_KEYS, SETTING_KEYS } from "./settings.js";

test("1243-S38 the server accepts Birth year and Compare me with", () => {
  for (const k of ["birthYear", "compareWith"])
    assert.ok(SETTING_KEYS.some((s) => s === k));
});

test("1243-S43 the server keeps existing keys and rejects an unknown one", () => {
  for (const k of ["ftp", "riderWeight", "spotifyTokens"])
    assert.ok(SETTING_KEYS.some((s) => s === k));
  const unknown: string = "turbo-theme";
  assert.ok(!SETTING_KEYS.some((s) => s === unknown));
});

test("1757-S1 the server accepts seasonPlanAsked", () => {
  assert.ok(SETTING_KEYS.some((s) => s === "seasonPlanAsked"));
});

test("1831-S3 the server accepts peakOfferDeclined", () => {
  assert.ok(SETTING_KEYS.some((s) => s === "peakOfferDeclined"));
});

test("1855-S2 the server accepts rideDebrief and does not treat it as secret", () => {
  assert.ok(SETTING_KEYS.some((s) => s === "rideDebrief"));
  assert.ok(!SECRET_KEYS.some((s) => s === "rideDebrief"));
});

test("2027-S1 the server accepts coach and genre and neither is secret", () => {
  for (const k of ["coach", "genre"]) {
    assert.ok(SETTING_KEYS.some((s) => s === k));
    assert.ok(!SECRET_KEYS.includes(k));
  }
});

test("2354-S1 the server accepts aiToolsAdd and does not treat it as secret", () => {
  assert.ok(SETTING_KEYS.some((s) => s === "aiToolsAdd"));
  assert.ok(!SECRET_KEYS.some((s) => s === "aiToolsAdd"));
});
