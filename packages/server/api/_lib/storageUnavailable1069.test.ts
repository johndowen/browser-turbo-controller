import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import { handleRideRecords, type RideRecordsDb } from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};

test("1069-S1 a refused store write is logged by message and answered storage-unavailable", async () => {
  const db: RideRecordsDb = {
    listRecords: async () => [],
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const blobs: RideBlobs = {
    put: async () => {
      throw new Error("Store is suspended: quota exceeded");
    },
    get: async () => null,
    list: async () => [],
    remove: async () => {},
  };
  const logged: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args.join(" "));
  let res: { status: number; body: unknown };
  try {
    res = (await handleRideRecords(
      {
        method: "PUT",
        authorization: "Bearer a",
        query: { id: "r1" },
        body: {
          id: "r1",
          startedAt: CONTRACT_NOW - 1000,
          durationSeconds: 60,
          load: 40,
          source: "recorded",
          name: "Morning",
          lines: ['{"t":1}'],
          summary: null,
        },
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as { status: number; body: unknown };
  } finally {
    console.error = original;
  }
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { error: "storage-unavailable" });
  assert.ok(
    logged.some((l) => l.includes("Store is suspended: quota exceeded")),
    `logged: ${JSON.stringify(logged)}`,
  );
});
