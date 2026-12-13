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
const row = (id: string, seq: number): RideRecord => ({
  id,
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 30,
  load: null,
  source: "recorded",
  name: id,
  summary: { name: id },
  version: 1,
  deleted: false,
  pointer: `p/${id}`,
  seq,
});
const call = async (since?: string) => {
  const rows = [row("R", 5), row("S", 4)];
  const db: RideRecordsDb = {
    listRecords: async () => rows,
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const blobs: RideBlobs = {
    put: async () => {},
    get: async (p) => (p === "p/S" ? gzipSync("[]") : null),
    list: async () => [{ pathname: "p/S", uploadedAt: 0 }],
    remove: async () => {},
  };
  return handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query: since === undefined ? {} : { since },
      body: null,
      now: CONTRACT_NOW,
    },
    { auth, db, blobs },
  );
};
type Body = {
  rides: { id: string; fileMissing?: boolean }[];
  cursor: number;
  deleted?: string[];
};

test("1289-S2 a record whose Ride File is missing is marked in the list", async () => {
  const r = await call();
  assert.equal(r.status, 200);
  const b: Body = JSON.parse(JSON.stringify(r.body));
  assert.equal(b.rides.find((x) => x.id === "R")?.fileMissing, true);
  assert.notEqual(b.rides.find((x) => x.id === "S")?.fileMissing, true);
  assert.equal(b.cursor, 5);
});

test("1289-S3 a missing record is in the changes even when its seq is at or below since", async () => {
  const r = await call("9");
  assert.equal(r.status, 200);
  const b: Body = JSON.parse(JSON.stringify(r.body));
  assert.deepEqual(
    b.rides.map((x) => x.id),
    ["R"],
  );
  assert.equal(b.rides[0]?.fileMissing, true);
  assert.deepEqual(b.deleted, []);
  assert.equal(b.cursor, 5);
});
