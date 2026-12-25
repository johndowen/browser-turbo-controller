import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { WORLD_TEST_TIMEOUT_MS } from "../../../../scripts/checks/worldTestTimeout.mjs";
import type { Auth } from "./auth.js";
import {
  handleSettingRecords,
  type SettingRecordsDb,
} from "./settingRecords.js";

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

test("1182-S5 the PGlite tests run and pass without DATABASE_URL or CLERK_SECRET_KEY", () => {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.CLERK_SECRET_KEY;
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(
    "pnpm",
    [
      "exec",
      "tsx",
      "--test",
      "--test-reporter=tap",
      "--test-name-pattern=1182-S[123]",
      "api/_lib/settingRecordsPglite1182.test.ts",
    ],
    {
      env,
      cwd: join(import.meta.dirname, "../.."),
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    },
  );
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /# pass 3\b/);
  assert.match(r.stdout, /# skipped 0\b/);
  assert.match(r.stdout, /# fail 0\b/);
});

test("1563-S1 a seasonPlan put is stored and returned", async () => {
  const plan = {
    holdFitness: 70,
    goals: [
      {
        kind: "peak",
        name: "Summer peak",
        date: "2031-07-01",
        targetFitness: 90,
      },
    ],
  };
  const rows: { key: string; value: string; at: number }[] = [];
  const db = {
    list: async () => rows,
    put: async (_u: string, r: { key: string; value: string; at: number }) => {
      rows.push(r);
    },
    putAll: async (
      _u: string,
      rs: { key: string; value: string; at: number }[],
    ) => {
      rows.push(...rs);
    },
  };
  const a: Auth = {
    verify: async (t) => (t === "a" ? { userId: "u1" } : null),
  };
  const call = (method: string, body: unknown) =>
    handleSettingRecords(
      { method, authorization: "Bearer a", body, now: 1_000_000 },
      { auth: a, db },
    );
  const p = await call("PUT", { key: "seasonPlan", value: plan, at: 999_000 });
  assert.equal(p.status, 200);
  assert.deepEqual(p.body, { ok: true });
  assert.deepEqual(rows, [
    { key: "seasonPlan", value: JSON.stringify(plan), at: 999_000 },
  ]);
  const g = await call("GET", null);
  assert.deepEqual(g.body, {
    settings: [{ key: "seasonPlan", value: plan, at: 999_000 }],
  });
});

const sortedSettings = (r: { body: unknown }) => {
  const list = Reflect.get(Object(r.body), "settings");
  return Array.isArray(list)
    ? [...list].sort((a, b) => a.key.localeCompare(b.key))
    : [];
};
const twoSettings = [
  { key: "ftp", value: 250, at: 1000 },
  { key: "riderWeight", value: 70, at: 1000 },
];

test("1926-S1 a batch put saves both settings and answers them", async () => {
  const { call } = await world();
  const r = await call("PUT", { settings: twoSettings });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { settings: twoSettings });
  assert.deepEqual(sortedSettings(await call("GET", null)), twoSettings);
});

test("1926-S2 a refused batch saves nothing", async () => {
  const { call } = await world();
  await call("PUT", { key: "ftp", value: 250, at: 1000 });
  const only = [{ key: "ftp", value: 250, at: 1000 }];
  const f = await call("PUT", {
    settings: [
      { key: "ftp", value: 260, at: 2000 },
      { key: "riderWeight", value: 70, at: 70001 },
    ],
  });
  assert.equal(f.status, 422);
  assert.deepEqual(f.body, { error: "That time is in the future." });
  assert.deepEqual(sortedSettings(await call("GET", null)), only);
  const c = await call("PUT", {
    settings: [
      { key: "ftp", value: 260, at: 2000 },
      { key: "intervals", value: { athleteId: "i1", apiKey: "k" }, at: 2000 },
    ],
  });
  assert.equal(c.status, 503);
  assert.deepEqual(c.body, { error: "Connections are not set up." });
  assert.deepEqual(sortedSettings(await call("GET", null)), only);
});

test("1926-S3 an older value in a batch does not win", async () => {
  const { call } = await world();
  await call("PUT", { key: "ftp", value: 276, at: 1000 });
  const r = await call("PUT", {
    settings: [
      { key: "ftp", value: 200, at: 500 },
      { key: "riderWeight", value: 70, at: 900 },
    ],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    settings: [
      { key: "ftp", value: 276, at: 1000 },
      { key: "riderWeight", value: 70, at: 900 },
    ],
  });
});

test("1926-S4 putAll sends one insert and no update or delete", async () => {
  const seen: string[] = [];
  const make = storeMod.settingRecordsStore;
  assert.equal(typeof make, "function");
  const db =
    typeof make === "function"
      ? make(async (t: string) => {
          seen.push(t.trim().toLowerCase());
          return [];
        })
      : {};
  const putAll = Reflect.get(db, "putAll");
  assert.equal(typeof putAll, "function");
  if (typeof putAll === "function")
    await putAll.call(db, "u1", [
      { key: "ftp", value: "250", at: 1000 },
      { key: "riderWeight", value: "70", at: 1000 },
    ]);
  assert.equal(seen.filter((t) => t.startsWith("insert")).length, 1);
  assert.equal(
    seen.filter((t) => t.startsWith("update") || t.startsWith("delete")).length,
    0,
  );
});

test("2013-S1 a batch with a key given twice is refused and saves nothing", async () => {
  const { call } = await world();
  await call("PUT", { key: "ftp", value: 250, at: 1000 });
  const r = await call("PUT", {
    settings: [
      { key: "ftp", value: 260, at: 2000 },
      { key: "riderWeight", value: 70, at: 2000 },
      { key: "ftp", value: 270, at: 3000 },
    ],
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "Bad Setting." });
  assert.deepEqual((await call("GET", null)).body, {
    settings: [{ key: "ftp", value: 250, at: 1000 }],
  });
});

test("2013-S2 a one-setting put racing a newer one never wins", async () => {
  const want = { settings: [{ key: "ftp", value: 260, at: 2000 }] };
  const a = await world();
  await Promise.all([
    a.call("PUT", { key: "ftp", value: 260, at: 2000 }),
    a.call("PUT", { key: "ftp", value: 250, at: 1000 }),
  ]);
  assert.deepEqual((await a.call("GET", null)).body, want);
  const b = await world();
  await Promise.all([
    b.call("PUT", { key: "ftp", value: 250, at: 1000 }),
    b.call("PUT", { settings: [{ key: "ftp", value: 260, at: 2000 }] }),
  ]);
  assert.deepEqual((await b.call("GET", null)).body, want);
});

test("2013-S3 a one-setting put uses putAll once and reads nothing", async () => {
  const calls: unknown[] = [];
  const db = {
    list: async (...a: unknown[]) => {
      calls.push(["list", ...a]);
      return [];
    },
    put: async (...a: unknown[]) => void calls.push(["put", ...a]),
    putAll: async (...a: unknown[]) => void calls.push(["putAll", ...a]),
  };
  const r = await handleSettingRecords(
    {
      method: "PUT",
      authorization: "Bearer t",
      body: { key: "ftp", value: 250, at: 1000 },
      now: NOW,
    },
    { auth, db },
  );
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
  assert.deepEqual(calls, [
    ["putAll", "u1", [{ key: "ftp", value: "250", at: 1000 }]],
  ]);
});

const noPutAllDb = () => {
  const calls: string[] = [];
  const db: SettingRecordsDb = {
    list: async () => {
      calls.push("list");
      return [];
    },
    put: async () => void calls.push("put"),
    putAll: async () => void calls.push("putAll"),
  };
  Reflect.deleteProperty(db, "putAll");
  return {
    calls,
    db,
  };
};

for (const [id, body] of [
  [
    "2022-S1 a one-setting put without putAll is unavailable and writes nothing",
    { key: "ftp", value: 250, at: 1000 },
  ],
  [
    "2022-S2 a batch put without putAll is unavailable and writes nothing",
    {
      settings: [
        { key: "ftp", value: 250, at: 1000 },
        { key: "riderWeight", value: 70, at: 1000 },
      ],
    },
  ],
] as const) {
  test(id, async () => {
    const { calls, db } = noPutAllDb();
    const r = await handleSettingRecords(
      { method: "PUT", authorization: "Bearer t", body, now: NOW },
      { auth, db },
    );
    assert.equal(r.status, 503);
    assert.deepEqual(r.body, { error: "The store is unavailable." });
    assert.deepEqual(calls, []);
  });
}
