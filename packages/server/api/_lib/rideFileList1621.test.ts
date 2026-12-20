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
