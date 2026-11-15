import { expect, test } from "vitest";

const assert = {
  equal: (a: unknown, b: unknown) => expect(a).toBe(b),
  deepEqual: (a: unknown, b: unknown) => expect(a).toEqual(b),
};

import {
  applySettingsToProfile,
  backoffMs,
  changedSettings,
  fakeSettingsServer,
  type LocalSettings,
  memorySyncStateStore,
  SettingsSync,
  type SettingValues,
  settingsOfProfile,
} from "./settingsSync.js";

function device(start: SettingValues = {}, clock = { t: 1_000 }) {
  let values: Record<string, unknown> = { ...start };
  const local: LocalSettings = {
    read: async () => ({ ...values }),
    apply: async (v) => {
      for (const [k, x] of Object.entries(v)) {
        if (x === null) delete values[k];
        else values[k] = x;
      }
    },
  };
  const state = memorySyncStateStore();
  const sync = new SettingsSync({ state, local, now: () => clock.t });
  const edit = (changes: SettingValues) => {
    values = { ...values, ...changes };
    sync.edited(changes);
  };
  return { sync, state, edit, values: () => values, clock };
}

test("a setting changed on one browser appears on another after sign-in", async () => {
  const server = fakeSettingsServer(() => 1_000);
  const a = device();
  a.edit({ ftp: 250, genre: "rock" });
  assert.equal(await a.sync.sync("u1", server), true);
  const b = device();
  await b.sync.sync("u1", server);
  assert.deepEqual(b.values(), { ftp: 250, genre: "rock" });
});

test("offline changes are kept in order and sent when the server returns", async () => {
  const server = fakeSettingsServer(() => 5_000);
  const a = device();
  await a.sync.sync("u1", server);
  server.down = true;
  a.clock.t = 2_000;
  a.edit({ ftp: 200 });
  a.clock.t = 3_000;
  a.edit({ ftp: 210 });
  assert.equal(await a.sync.sync("u1", server), false);
  assert.equal(a.sync.pending, 2);
  const restarted = new SettingsSync({
    state: a.state,
    local: { read: async () => ({}), apply: async () => {} },
    now: () => 4_000,
  });
  server.down = false;
  assert.equal(await restarted.sync("u1", server), true);
  assert.deepEqual(
    server.log.map((c) => c.value),
    [200, 210],
  );
  assert.equal(restarted.pending, 0);
});

test("two browsers editing the same setting settle on the later edit", async () => {
  const server = fakeSettingsServer(() => 10_000);
  const a = device();
  const b = device();
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  b.clock.t = 3_000;
  b.edit({ ftp: 300 });
  a.clock.t = 2_000;
  a.edit({ ftp: 200 });
  await b.sync.sync("u1", server);
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  assert.equal(a.values().ftp, 300);
  assert.equal(b.values().ftp, 300);
});

test("a change timestamped in the future is rejected by the server and dropped", async () => {
  const server = fakeSettingsServer(() => 1_000);
  const a = device({}, { t: 9_999_999 });
  a.edit({ ftp: 999 });
  assert.equal(await a.sync.sync("u1", server), true);
  assert.equal(server.rows.ftp, undefined);
  assert.equal(a.sync.pending, 0);
});

test("first sign-in: the account wins where it has a value, local-only is uploaded, nothing is deleted", async () => {
  const server = fakeSettingsServer(() => 1_000);
  const other = device();
  other.edit({ ftp: 280 });
  await other.sync.sync("u1", server);
  const a = device({ ftp: 150, riderWeight: 70 }, { t: 5_000 });
  a.edit({ ftp: 150 });
  await a.sync.sync("u1", server);
  assert.deepEqual(a.values(), { ftp: 280, riderWeight: 70 });
  assert.deepEqual(server.rows.riderWeight?.value, 70);
});

test("sync failing never throws", async () => {
  const server = fakeSettingsServer(() => 1_000);
  server.down = true;
  const a = device();
  a.edit({ ftp: 1 });
  assert.equal(await a.sync.sync("u1", server), false);
  assert.equal(backoffMs(1), 5_000);
  assert.equal(backoffMs(2), 10_000);
  assert.equal(backoffMs(99), 300_000);
});

test("profile mapping covers only synced fields", () => {
  const profile = {
    ftp: 250,
    theme: "dark" as const,
    intervals: { athleteId: "i1", apiKey: "secret" },
    riderWeight: 70,
  };
  assert.deepEqual(settingsOfProfile(profile), {
    ftp: 250,
    riderWeight: 70,
    intervals: { athleteId: "i1", apiKey: "secret" },
  });
  assert.deepEqual(
    changedSettings({ ftp: 250 }, { ftp: 260, riderWeight: 70 }),
    { ftp: 260, riderWeight: 70 },
  );
  assert.deepEqual(changedSettings({ ftp: 250 }, {}), { ftp: null });
  const merged = applySettingsToProfile(profile, {
    ftp: 300,
    riderWeight: null,
  });
  assert.equal(merged.ftp, 300);
  assert.equal(merged.riderWeight, undefined);
  assert.equal(merged.theme, "dark");
  assert.equal(merged.intervals?.apiKey, "secret");
});

test("the intervals.icu connection maps both ways and a bad one is ignored", () => {
  const set = applySettingsToProfile(null, {
    intervals: { athleteId: "i2", apiKey: "k2" },
  });
  assert.deepEqual(set.intervals, { athleteId: "i2", apiKey: "k2" });
  assert.equal(
    applySettingsToProfile(set, { intervals: null }).intervals,
    undefined,
  );
  assert.equal(
    applySettingsToProfile(set, { intervals: "x" }).intervals,
    undefined,
  );
});

test("starting form and builder mode map both ways and bad values are ignored", () => {
  const form = { fitness: 40, fatigue: 50, asOf: "2026-11-01" };
  const profile = applySettingsToProfile(null, {
    startingForm: form,
    builderMode: "text",
    thresholdHeartRate: 170,
  });
  assert.deepEqual(settingsOfProfile(profile), {
    startingForm: form,
    builderMode: "text",
    thresholdHeartRate: 170,
  });
  const bad = applySettingsToProfile(profile, {
    startingForm: "x",
    builderMode: "other",
    ftp: "fast",
  });
  assert.deepEqual(settingsOfProfile(bad), { thresholdHeartRate: 170 });
});

test("the retry delay grows after each failure", async () => {
  const server = fakeSettingsServer(() => 1_000);
  server.down = true;
  const a = device();
  await a.sync.sync("u1", server);
  await a.sync.sync("u1", server);
  assert.equal(a.sync.retryInMs, 10_000);
});
