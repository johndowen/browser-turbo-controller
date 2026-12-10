import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Auth } from "./auth.js";
import { handleSettingRecords } from "./settingRecords.js";

const storeMod: Record<string, unknown> = await import(
  "./settingRecordsStore.js"
).catch(() => ({}));
const dbMod = await import("./db.js");

type Query = (t: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;
const auth: Auth = {
  verify: async (t) => (t === "t" ? { userId: "u1" } : null),
};
const NOW = 10_000;

const world = async () => {
  const pg = new PGlite();
  const query: Query = async (t, p) => (await pg.query(t, p)).rows as never;
  const make = storeMod.settingRecordsStore as
    | ((q: Query) => Parameters<typeof handleSettingRecords>[1]["db"])
    | undefined;
  const db = make ? make(query) : { list: async () => [], put: async () => {} };
  const call = (method: string, body: unknown) =>
    handleSettingRecords(
      { method, authorization: "Bearer t", body, now: NOW },
      { auth, db },
    );
  return { call };
};

test("1182-S1 a put then a get returns the stored ftp", async () => {
  const { call } = await world();
  await call("PUT", { key: "ftp", value: 276, at: 1000 });
  const r = await call("GET", null);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    settings: [{ key: "ftp", value: 276, at: 1000 }],
  });
});

test("1182-S2 an older put does not replace a newer ftp", async () => {
  const { call } = await world();
  await call("PUT", { key: "ftp", value: 276, at: 1000 });
  const p = await call("PUT", { key: "ftp", value: 200, at: 500 });
  assert.equal(p.status, 200);
  const r = await call("GET", null);
  assert.deepEqual(r.body, {
    settings: [{ key: "ftp", value: 276, at: 1000 }],
  });
});

test("1182-S3 W' is stored and returned", async () => {
  const { call } = await world();
  const p = await call("PUT", { key: "wPrime", value: 20000, at: 1000 });
  assert.equal(p.status, 200);
  const r = await call("GET", null);
  assert.deepEqual(r.body, {
    settings: [{ key: "wPrime", value: 20000, at: 1000 }],
  });
});

test("1182-S4 neonSettingRecordsDb builds the store over the injected neon", async () => {
  const calls: { text: string; params?: unknown[] }[] = [];
  const build = (() => ({
    query: async (text: string, params?: unknown[]) => {
      calls.push({ text, params });
      return text.startsWith("select")
        ? [{ key: "ftp", body: "276", at: 1000 }]
        : [];
    },
  })) as never;
  const db = dbMod.neonSettingRecordsDb("postgres://u:p@127.0.0.1:1/x", build);
  const rows = await db.list("u1").catch(() => "failed");
  await db.put("u1", { key: "ftp", value: "1", at: 1 }).catch(() => {});
  assert.deepEqual(rows, [{ key: "ftp", value: "276", at: 1000 }]);
  assert.ok(calls.some((c) => c.text.startsWith("insert")));
});
