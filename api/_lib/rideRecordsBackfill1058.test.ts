import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import {
  listRides,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "../../packages/core/src/index.js";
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

const rideLines = async (): Promise<string[]> => {
  const files = memoryRideFileStore();
  let now = CONTRACT_NOW - 100_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("r1"),
    id: "r1",
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
  return files.read("r1");
};

const world = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const stats = { reads: 0, puts: 0 };
  const db: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, row) => {
      stats.puts += 1;
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => {
      stats.reads += 1;
      return files.get(p) ?? null;
    },
    list: async () => [],
    remove: async () => {},
  };
  const seed = (id: string, lines: string[] | null, i = 0) => {
    const pointer = `rides/u1/${id}.records.json.gz`;
    if (lines) files.set(pointer, gzipSync(JSON.stringify(lines)));
    rows.set(id, {
      id,
      startedAt: CONTRACT_NOW - 1_000_000 - i * 1000,
      durationSeconds: 30,
      load: null,
      source: "recorded",
      name: "Sweet",
      summary: null,
      version: 1,
      deleted: false,
      pointer,
      seq: i + 1,
    });
  };
  const list = async () =>
    (await handleRideRecords(
      {
        method: "GET",
        authorization: "Bearer a",
        query: {},
        body: undefined,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as {
      status: number;
      body: { rides: { id: string; summary: unknown; version: number }[] };
    };
  return { rows, stats, seed, list };
};

test("1058-S1 a Ride with no summary gets one worked out from its file, saved with a new version and listed", async () => {
  const { seed, list, rows } = world();
  seed("r1", await rideLines());
  const reply = await list();
  assert.equal(reply.status, 200);
  const ride = reply.body.rides[0];
  assert.ok(ride?.summary, "listed with a summary");
  assert.equal(ride?.version, 2);
  assert.ok(rows.get("r1")?.summary);
  assert.equal(rows.get("r1")?.version, 2);
});

test("1058-S2 43 Rides with no summary: at most 10 are worked out per listing, the next listing does the next 10", async () => {
  const { seed, list, stats } = world();
  const lines = await rideLines();
  for (let i = 0; i < 43; i++) seed(`r${i}`, lines, i);
  const first = await list();
  assert.equal(first.body.rides.length, 43);
  assert.equal(first.body.rides.filter((r) => r.summary).length, 10);
  assert.equal(stats.puts, 10);
  assert.equal(stats.reads, 10);
  const second = await list();
  assert.equal(second.body.rides.filter((r) => r.summary).length, 20);
});

test("1058-S3 a Ride whose file is missing or unreadable is listed without a summary, the listing succeeds, and it is tried once", async () => {
  const { seed, list, stats } = world();
  seed("gone", null, 0);
  seed("bad", ["not json"], 1);
  const reply = await list();
  assert.equal(reply.status, 200);
  assert.equal(reply.body.rides.length, 2);
  assert.ok(reply.body.rides.every((r) => !r.summary));
  assert.equal(stats.reads, 2);
});

test("1058-S4 the summary the account works out equals the summary the app works out for the same Ride File", async () => {
  const { seed, list } = world();
  const lines = await rideLines();
  seed("r1", lines);
  const account = (await list()).body.rides[0]?.summary as Record<
    string,
    unknown
  >;
  const store = memoryRideFileStore();
  const f = store.file("r1");
  for (const l of lines) f.append(l);
  const {
    id: _id,
    laps: _laps,
    possibleDuplicateOf: _p,
    ...app
  } = (await listRides(store))[0] as unknown as Record<string, unknown>;
  assert.ok(account, "account summary present");
  assert.deepEqual(account, app);
});

test("1058-S5 a Ride that already has a summary is listed as stored, with no file read and no save", async () => {
  const w = world();
  w.seed("done", null);
  const row = w.rows.get("done");
  if (!row) throw new Error("seed failed");
  const summary = { stored: true };
  w.rows.set("done", { ...row, summary } as RideRecord);
  const res = await w.list();
  assert.equal(res.status, 200);
  assert.equal(res.body.rides.length, 1);
  assert.deepEqual(res.body.rides[0]?.summary, summary);
  assert.equal(res.body.rides[0]?.version, 1);
  assert.equal(w.stats.reads, 0);
  assert.equal(w.stats.puts, 0);
});
