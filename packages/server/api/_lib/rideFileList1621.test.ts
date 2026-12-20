import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import { neonRideFiles, type Sql } from "./neonRideFiles.js";
import { handleRideRecords, type RideRecordsDb } from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

test("1621-S1 a Ride File list looks up only the prefix's pathnames", async () => {
  const seen: { text: string; values: unknown[] }[] = [];
  const stored = [
    "rides/u1/b.json.gz",
    "rides/u2/c.json.gz",
    "rides/u1/a.json.gz",
  ];
  const sql: Sql = async (strings, ...values) => {
    const text = strings.join("?");
    seen.push({ text, values });
    if (!/^\s*select pathname/i.test(text)) return [];
    const like = String(values[0] ?? "");
    const rows = stored
      .filter((p) => !like || p.startsWith(like.replace(/%$/, "")))
      .map((pathname) => ({ pathname, uploaded_at: 0 }));
    return rows;
  };
  const { rideBlobs } = neonRideFiles(sql);
  const out = await rideBlobs.list("rides/u1/");
  const selects = seen.filter((s) => /select pathname/i.test(s.text));
  assert.equal(selects.length, 1);
  assert.match(selects[0]?.text ?? "", /where pathname like/i);
  assert.deepEqual(selects[0]?.values, ["rides/u1/%"]);
  assert.deepEqual(
    out.map((o) => o.pathname),
    ["rides/u1/a.json.gz", "rides/u1/b.json.gz"],
  );
});

test("1621-S2 a Ride list sync lists only the signed-in Rider's Ride Files", async () => {
  const auth: Auth = {
    verify: async (t) => (t === "a" ? { userId: "u1" } : null),
  };
  const db: RideRecordsDb = {
    listRecords: async () => [
      {
        id: "R",
        startedAt: CONTRACT_NOW - 1000,
        durationSeconds: 30,
        load: null,
        source: "recorded",
        name: "R",
        summary: { name: "R" },
        version: 1,
        deleted: false,
        pointer: "rides/u1/R.json.gz",
        seq: 1,
      },
    ],
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const calls: unknown[][] = [];
  const blobs: RideBlobs = {
    put: async () => {},
    get: async () => null,
    list: async (...args: unknown[]) => {
      calls.push(args);
      return [];
    },
    remove: async () => {},
  };
  await handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query: {},
      body: null,
      now: CONTRACT_NOW,
    },
    { auth, db, blobs },
  );
  assert.deepEqual(calls, [["rides/u1/"]]);
});

type SyncKey = { id: string; pointer: string; deleted: boolean; seq: number };
const fullRecord = (id: string, seq: number, deleted = false) => ({
  id,
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 30,
  load: null,
  source: "recorded",
  name: id,
  summary: { name: id },
  version: 1,
  deleted,
  pointer: `rides/u1/${id}.json.gz`,
  seq,
});
const syncWorld = (
  keys: SyncKey[],
  present: string[],
  changed: ReturnType<typeof fullRecord>[],
  last: number,
) => {
  const reads: string[] = [];
  const changedArgs: unknown[][] = [];
  const auth: Auth = {
    verify: async (t) => (t === "a" ? { userId: "u1" } : null),
  };
  const db: RideRecordsDb = {
    listRecords: async () => {
      reads.push("listRecords");
      return [];
    },
    getRecord: async () => null,
    putRecord: async () => {},
    listSyncKeys: async () => keys,
    listChanged: async (...args: unknown[]) => {
      reads.push("listChanged");
      changedArgs.push(args);
      return changed;
    },
    lastSeq: async () => last,
  };
  const blobs: RideBlobs = {
    put: async () => {},
    get: async () => null,
    list: async () => present.map((pathname) => ({ pathname, uploadedAt: 0 })),
    remove: async () => {},
  };
  const get = (since: string) =>
    handleRideRecords(
      {
        method: "GET",
        authorization: "Bearer a",
        query: { since },
        body: null,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    );
  return { reads, changedArgs, get };
};

test("1639-S1 a sync with nothing changed reads only the changes", async () => {
  const w = syncWorld(
    [
      { id: "A", pointer: "rides/u1/A.json.gz", deleted: false, seq: 1 },
      { id: "B", pointer: "rides/u1/B.json.gz", deleted: false, seq: 2 },
    ],
    ["rides/u1/A.json.gz", "rides/u1/B.json.gz"],
    [],
    2,
  );
  const out = await w.get("2");
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { rides: [], deleted: [], cursor: 2 });
  assert.deepEqual(w.reads, ["listChanged"]);
});

test("1639-S2 a sync reads in full only the changed and the file-missing Rides", async () => {
  const w = syncWorld(
    [
      { id: "A", pointer: "rides/u1/A.json.gz", deleted: false, seq: 1 },
      { id: "B", pointer: "rides/u1/B.json.gz", deleted: false, seq: 2 },
      { id: "C", pointer: "rides/u1/C.json.gz", deleted: true, seq: 3 },
    ],
    ["rides/u1/B.json.gz"],
    [fullRecord("A", 1), fullRecord("B", 2), fullRecord("C", 3, true)],
    3,
  );
  const out = await w.get("1");
  assert.deepEqual(w.changedArgs, [["u1", 1, ["A"]]]);
  const body = JSON.parse(JSON.stringify(out.body));
  assert.deepEqual(
    body.rides.map((r: { id: string }) => r.id),
    ["A", "B"],
  );
  assert.equal(body.rides[0]?.fileMissing, true);
  assert.equal(body.rides[1]?.fileMissing, undefined);
  assert.deepEqual(body.deleted, ["C"]);
  assert.equal(body.cursor, 3);
});
