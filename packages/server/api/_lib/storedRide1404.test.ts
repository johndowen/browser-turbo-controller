import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryRideFileStore, Ride, simulatedTurbo } from "@turbo/core";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResult, RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const NOW = 1_800_000_000_000;

const ride = async () => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Stored",
    text: "Warmup\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("s"),
    id: "s",
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  for (let i = 0; i < 40; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return files.read("s");
};

test("1404-S2 a stored Ride gives its Ride File lines from one read, and a Ride with no stored data is named as missing", async () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const results = new Map<string, RideResult>();
  const db: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, row) => {
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async () => {},
  };
  const resultsDb: RideResultsDb = {
    listResults: async () => [...results.values()],
    hasResult: async (_u, id) => results.has(id),
    putResult: async (_u, r) => {
      results.set(r.id, r);
    },
    removeResult: async (_u, id) => {
      results.delete(id);
    },
  };
  const call = (
    method: string,
    query: Record<string, string>,
    body?: unknown,
  ) =>
    handleRideRecords(
      { method, authorization: "Bearer a", query, body, now: NOW },
      { auth, db, blobs, results: resultsDb },
    );
  const lines = await ride();
  const put = await call(
    "PUT",
    {},
    {
      id: "s",
      startedAt: NOW,
      durationSeconds: 40,
      load: 10,
      source: "recorded",
      name: "Stored",
      lines,
    },
  );
  assert.equal(put.status, 200);
  const base = rows.get("s");
  if (!base) throw new Error("no row");
  rows.set("bare", { ...base, id: "bare", name: "Bare" });
  files.clear();
  const one = await call("GET", { stored: "s" });
  assert.deepEqual(one.body, { lines });
  const index = await call("GET", { stored: "" });
  assert.deepEqual(index.body, {
    ids: ["s"],
    missing: [{ id: "bare", name: "Bare" }],
  });
  assert.equal((await call("GET", { stored: "bare" })).status, 404);
});
