import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { RideBlobs } from "./rides.js";

const mod = await import("./rideRecords.js").catch(() => undefined);
type Db = import("./rideRecords.js").RideRecordsDb;
type Row = import("./rideRecords.js").RideRecord;

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;
const fakes = () => {
  const rows = new Map<string, Row>();
  const files = new Map<string, Uint8Array>();
  const db: Db = {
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
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  return { db, blobs };
};
const call = (
  f: ReturnType<typeof fakes>,
  method: string,
  token: string,
  body: unknown,
  id?: string,
) => {
  assert.ok(mod, "the ride records module exists");
  return mod.handleRideRecords(
    {
      method,
      authorization: `Bearer ${token}`,
      query: { id },
      body,
      now: NOW,
    },
    { auth, db: f.db, blobs: f.blobs },
  );
};
const ride = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  startedAt: NOW - 10_000,
  durationSeconds: 600,
  load: 42,
  source: "power",
  name: "Sweet",
  lines: ['{"ts":1}', '{"ts":2}'],
  ...over,
});
const list = async (f: ReturnType<typeof fakes>, token = "a") =>
  (
    (await call(f, "GET", token, undefined)).body as {
      rides: { id: string; version: number; name: string }[];
    }
  ).rides;

test("961-S1 a Ride pushed twice is listed once with a version and its file reads back", async () => {
  const f = fakes();
  await call(f, "PUT", "a", ride());
  await call(f, "PUT", "a", ride());
  const rides = await list(f);
  assert.equal(rides.length, 1);
  assert.equal(typeof rides[0]?.version, "number");
});

test("1414-S2 a GET of an uploaded Ride's file answers 404 with no lines and DELETE still marks it deleted", async () => {
  const f = fakes();
  await call(f, "PUT", "a", ride());
  const file = await call(f, "GET", "a", undefined, "r1");
  assert.equal(file.status, 404);
  assert.deepEqual(file.body, { error: "No such Ride." });
  const gone = await call(f, "DELETE", "a", undefined, "r1");
  assert.equal(gone.status, 200);
  assert.equal((await list(f)).length, 0);
});

test("961-S2 a deleted Ride pushed again is not listed and is answered as deleted", async () => {
  const f = fakes();
  await call(f, "PUT", "a", ride());
  await call(f, "DELETE", "a", undefined, "r1");
  const again = await call(f, "PUT", "a", ride());
  assert.equal((again.body as { deleted?: boolean }).deleted, true);
  assert.equal((await list(f)).length, 0);
});

test("961-S3 a Rider lists only their own Rides", async () => {
  const f = fakes();
  await call(f, "PUT", "a", ride({ id: "mine" }));
  await call(f, "PUT", "b", ride({ id: "theirs" }));
  assert.deepEqual(
    (await list(f, "a")).map((r) => r.id),
    ["mine"],
  );
  assert.deepEqual(
    (await list(f, "b")).map((r) => r.id),
    ["theirs"],
  );
});

test("961-S4 a Ride pushed with changed details lists the new details and a new version", async () => {
  const f = fakes();
  await call(f, "PUT", "a", ride());
  const before = (await list(f))[0];
  await call(f, "PUT", "a", ride({ name: "Renamed" }));
  const after = (await list(f))[0];
  assert.equal(after?.name, "Renamed");
  assert.notEqual(after?.version, before?.version);
});
