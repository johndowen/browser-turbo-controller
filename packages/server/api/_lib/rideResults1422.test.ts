import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import {
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import { neonRideResultsDb } from "./db.js";
import type { Sql } from "./neonRideFiles.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

const world = () => {
  const pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const db: RideRecordsDb = {
    listRecords: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRecord: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    putRecord: async (u, row) => {
      rows.set(`${u}/${row.id}`, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () =>
      [...files.keys()].map((pathname) => ({ pathname, uploadedAt: 0 })),
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const results = neonRideResultsDb("postgres://none", sql);
  return { db, blobs, results, rows, files, sql };
};
type World = ReturnType<typeof world>;

const call = (
  w: World,
  method: string,
  query: Record<string, string>,
  body?: unknown,
  token = "a",
) =>
  handleRideRecords(
    { method, authorization: `Bearer ${token}`, query, body, now: NOW },
    { auth, db: w.db, blobs: w.blobs, results: w.results },
  );

const hard = async (id: string, ftp = 250) => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Hard",
    text: "Hard\n-5m 100%",
    ftp,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 300; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return files.read(id);
};

type Body = Record<string, unknown>;
const isBody = (v: unknown): v is Body => typeof v === "object" && v !== null;
const num = (v: unknown): number => (typeof v === "number" ? v : -1);
const get = async (w: World, query: Record<string, string>, token = "a") => {
  const r = await call(w, "GET", query, undefined, token);
  assert.equal(r.status, 200);
  const parsed: unknown = JSON.parse(JSON.stringify(r.body));
  assert.ok(isBody(parsed));
  return parsed;
};
const filledOf = (body: unknown): number =>
  isBody(body) ? num(body.filled) : -1;

const seedRides = async (w: World, count: number, lines: readonly string[]) => {
  for (let i = 0; i < count; i++) {
    const id = `m${String(i).padStart(3, "0")}`;
    await w.db.putRecord("u1", {
      seq: i + 1,
      id,
      startedAt: NOW - (i + 1) * DAY,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      summary: null,
      version: 1,
      deleted: false,
      pointer: `u1/${id}`,
    });
    await w.blobs.put(`u1/${id}`, gzipSync(JSON.stringify(lines)));
  }
};

test("1422-S1 the fill and the incomplete count never select samples or lines", async () => {
  const w = world();
  const lines = await hard("s");
  await seedRides(w, 3, lines);
  const seen: string[] = [];
  const spy: Sql = async (strings, ...values) => {
    seen.push(strings.join("?"));
    return w.sql(strings, ...values);
  };
  const results = neonRideResultsDb("postgres://none", spy);
  const deps = { auth, db: w.db, blobs: w.blobs, results };
  const run = (method: string, query: Record<string, string>) =>
    handleRideRecords(
      { method, authorization: "Bearer a", query, body: undefined, now: NOW },
      deps,
    );
  await run("POST", { fill: "1" });
  await run("GET", { incomplete: "1" });
  await run("POST", { fill: "1" });
  const selects = seen.filter((t) => /\bselect\b/i.test(t));
  assert.ok(selects.length > 0);
  for (const text of selects) {
    const list = text.replace(/\bfrom\b[\s\S]*$/i, "");
    const bare = list
      .replace(/lines\s+is\s+not\s+null/gi, "")
      .replace(/lines\s*=\s*'\[\]'::jsonb/gi, "");
    assert.doesNotMatch(bare, /\b(samples|lines)\b/, text);
  }
});

test("1422-S2 an account with 200 full Rides fills in batches and every answer stays under 2 MB", async () => {
  const w = world();
  const lines = await hard("big");
  await seedRides(w, 200, lines);
  let filled = 0;
  let calls = 0;
  do {
    const r = await call(w, "POST", { fill: "1", limit: "20" });
    filled = filledOf(r.body);
    calls += 1;
  } while (filled >= 20 && calls < 20);
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
  const queries: Record<string, string>[] = [
    { bands: "1" },
    { bests: "1" },
    { rideBests: "1" },
    { drift: "1" },
  ];
  for (const q of queries) {
    const r = await call(w, "GET", q);
    assert.equal(r.status, 200);
    assert.ok(JSON.stringify(r.body).length < 2_000_000, JSON.stringify(q));
  }
});

test("1422-S3 a Ride that cannot be worked out does not lose the others in its batch", async () => {
  const w = world();
  const lines = await hard("t");
  await seedRides(w, 5, lines);
  const get0 = w.blobs.get;
  w.blobs.get = async (p) => {
    if (p === "u1/m001") throw new Error("storage down");
    return get0(p);
  };
  await call(w, "POST", { fill: "1", limit: "20" });
  const stored = (await w.results.listResults("u1")).map((r) => r.id).sort();
  assert.deepEqual(stored, ["m000", "m002", "m003", "m004"]);
  w.blobs.get = get0;
  await call(w, "POST", { fill: "1", limit: "20" });
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
});
