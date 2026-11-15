import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import {
  handleSettings,
  type SettingsDb,
  type StoredSetting,
} from "./settings.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000;
const fakeDb = () => {
  const rows = new Map<string, StoredSetting>();
  const db: SettingsDb = {
    allSettings: async (u) =>
      Object.fromEntries(
        [...rows]
          .filter(([k]) => k.startsWith(`${u}/`))
          .map(([k, v]) => [k.slice(u.length + 1), v]),
      ),
    putSetting: async (u, key, s) => void rows.set(`${u}/${key}`, s),
  };
  return db;
};
const put = (token: string, body: unknown, db: SettingsDb) =>
  handleSettings(
    { method: "PUT", authorization: `Bearer ${token}`, body, now: NOW },
    { auth, db },
  );
const get = (token: string, db: SettingsDb) =>
  handleSettings(
    { method: "GET", authorization: `Bearer ${token}`, body: null, now: NOW },
    { auth, db },
  );

test("a request without a valid token is refused", async () => {
  const db = fakeDb();
  const r = await handleSettings(
    { method: "GET", authorization: undefined, body: null, now: NOW },
    { auth, db },
  );
  assert.equal(r.status, 401);
  assert.equal((await get("bad", db)).status, 401);
});

test("a Rider reads back only their own settings", async () => {
  const db = fakeDb();
  await put("a", { key: "ftp", value: 250, at: NOW - 5 }, db);
  assert.deepEqual((await get("a", db)).body, {
    settings: { ftp: { value: 250, at: NOW - 5 } },
  });
  assert.deepEqual((await get("b", db)).body, { settings: {} });
});

test("a later edit wins and an older one is ignored", async () => {
  const db = fakeDb();
  await put("a", { key: "ftp", value: 300, at: NOW - 1 }, db);
  await put("a", { key: "ftp", value: 100, at: NOW - 50 }, db);
  assert.deepEqual((await get("a", db)).body, {
    settings: { ftp: { value: 300, at: NOW - 1 } },
  });
});

test("a time in the future is rejected", async () => {
  const db = fakeDb();
  const r = await put("a", { key: "ftp", value: 1, at: NOW + 3_600_000 }, db);
  assert.equal(r.status, 422);
  assert.deepEqual((await get("a", db)).body, { settings: {} });
});

test("only the synced settings are accepted", async () => {
  const db = fakeDb();
  for (const key of ["theme", "dock", "pairedDevices", "uploadedRides"])
    assert.equal((await put("a", { key, value: 1, at: 1 }, db)).status, 400);
});
