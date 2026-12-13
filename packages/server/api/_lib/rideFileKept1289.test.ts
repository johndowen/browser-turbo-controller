import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const fakes = (failPut = false) => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  let puts = 0;
  const db: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, row) => {
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      puts++;
      if (failPut) throw new Error("down");
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () =>
      [...files.keys()].map((pathname) => ({ pathname, uploadedAt: 0 })),
    remove: async () => {},
  };
  return { rows, files, db, blobs, puts: () => puts };
};
const call = (
  f: ReturnType<typeof fakes>,
  method: string,
  body: unknown,
  query: Record<string, string | undefined> = {},
) =>
  handleRideRecords(
    {
      method,
      authorization: "Bearer a",
      query,
      body,
      now: CONTRACT_NOW,
    },
    { auth, db: f.db, blobs: f.blobs },
  );
const summary = {
  name: "R",
  startedAt: CONTRACT_NOW - 10_000,
  durationSeconds: 600,
  load: 42,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [{ percentOfFtp: 80, zone: 3 }],
};
const put = (over: Record<string, unknown> = {}) => ({
  id: "R",
  startedAt: CONTRACT_NOW - 10_000,
  durationSeconds: 600,
  load: 42,
  source: "power",
  name: "R",
  lines: ['{"ts":1}', '{"ts":2}'],
  summary,
  ...over,
});
type Listed = { rides: { id: string; fileMissing?: boolean }[] };
const parse = (b: unknown): Listed => JSON.parse(JSON.stringify(b));

test("1289-S9 a failing store on a new Ride answers 503 and keeps no record", async () => {
  const f = fakes(true);
  const r = await call(f, "PUT", put());
  assert.equal(r.status, 503);
  assert.deepEqual(r.body, { error: "storage-unavailable" });
  assert.equal(await f.db.getRecord("u1", "R"), null);
});

test("1289-S10 a failing store on an existing Ride keeps its version and fields", async () => {
  const f = fakes();
  await call(f, "PUT", put());
  const before = structuredClone(await f.db.getRecord("u1", "R"));
  assert.ok(before);
  const failing = fakes(true);
  failing.rows.set("R", before);
  const r = await call(failing, "PUT", put({ lines: ['{"ts":9}'] }));
  assert.equal(r.status, 503);
  assert.deepEqual(r.body, { error: "storage-unavailable" });
  assert.deepEqual(failing.rows.get("R"), before);
});

test("1289-S11 a PUT for a deleted Ride answers deleted and stores nothing", async () => {
  const f = fakes();
  await call(f, "PUT", put());
  await call(f, "DELETE", undefined, { id: "R" });
  const before = f.puts();
  const r = await call(f, "PUT", put());
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, deleted: true });
  assert.equal(f.rows.get("R")?.deleted, true);
  assert.equal(f.puts(), before);
  const list = parse((await call(f, "GET", undefined)).body);
  assert.deepEqual(list.rides, []);
});

test("1289-S14 a record whose file is present has no missing mark, with or without since", async () => {
  const f = fakes();
  await call(f, "PUT", put());
  f.files.set(f.rows.get("R")?.pointer ?? "", gzipSync("[]"));
  for (const query of [{}, { since: "0" }]) {
    const b = parse((await call(f, "GET", undefined, query)).body);
    assert.equal(b.rides.length, 1);
    assert.equal("fileMissing" in (b.rides[0] ?? {}), false);
  }
});
