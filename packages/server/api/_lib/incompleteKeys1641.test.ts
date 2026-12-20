import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};

const record = (id: string): RideRecord => ({
  id,
  startedAt: CONTRACT_NOW - 3600000,
  durationSeconds: 30,
  load: null,
  source: "recorded",
  name: id,
  summary: { name: id },
  version: 1,
  deleted: false,
  pointer: `rides/u1/${id}.json.gz`,
  seq: 1,
});

const run = async (noRecording: boolean) => {
  const reads: string[] = [];
  const db: RideRecordsDb = {
    listRecords: async () => {
      reads.push("listRecords");
      return [];
    },
    getRecord: async () => {
      reads.push("getRecord");
      return noRecording ? record("A") : null;
    },
    putRecord: async () => {},
    listSyncKeys: async () => [
      { id: "A", pointer: "rides/u1/A.json.gz", deleted: false, seq: 1 },
      { id: "B", pointer: "rides/u1/B.json.gz", deleted: false, seq: 2 },
      { id: "C", pointer: "rides/u1/C.json.gz", deleted: true, seq: 3 },
    ],
  };
  const results: RideResultsDb = {
    listResults: async () => [],
    listStatus: async () => [
      { id: "A", complete: true, noRecording, hasBests: !noRecording },
    ],
    hasResult: async () => false,
    putResult: async () => {},
    removeResult: async () => {},
  };
  const blobs: RideBlobs = {
    put: async () => {},
    get: async () => null,
    list: async () => [],
    remove: async () => {},
  };
  const res = await handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { incomplete: "1" },
      body: null,
      now: CONTRACT_NOW,
    },
    { auth, db, blobs, results },
  );
  return { res, reads };
};

test("1641-S1 the incomplete check reads only the key columns", async () => {
  const { res, reads } = await run(false);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { incomplete: 1 });
  assert.deepEqual(reads, []);
});

test("1641-S2 one full record is read only for a Ride marked as having no recording", async () => {
  const { res, reads } = await run(true);
  assert.deepEqual(res.body, { incomplete: 1 });
  assert.deepEqual(reads, ["getRecord"]);
});
