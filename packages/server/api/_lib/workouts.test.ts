import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import {
  handlePurge,
  handleWorkouts,
  MARKER_MS,
  type StoredWorkoutRow,
  type WorkoutsDb,
} from "./workouts.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;
const fakeDb = () => {
  const rows = new Map<string, StoredWorkoutRow>();
  const db: WorkoutsDb = {
    allWorkouts: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    putWorkout: async (u, row) => {
      const have = rows.get(`${u}/${row.id}`);
      if (!have || row.at > have.at) rows.set(`${u}/${row.id}`, row);
    },
    purgeMarkers: async (before) => {
      let n = 0;
      for (const [k, v] of rows)
        if (v.deleted && v.at < before) {
          rows.delete(k);
          n++;
        }
      return n;
    },
  };
  return db;
};
const req = (method: string, token: string | undefined, body: unknown) => ({
  method,
  authorization: token ? `Bearer ${token}` : undefined,
  body,
  now: NOW,
});
const change = (over: Record<string, unknown> = {}) => ({
  id: "w1",
  deleted: false,
  name: "Sweet",
  text: "5m 100%",
  at: NOW - 10,
  ...over,
});

test("a request without a valid token is refused", async () => {
  const db = fakeDb();
  assert.equal(
    (await handleWorkouts(req("GET", undefined, null), { auth, db })).status,
    401,
  );
  assert.equal(
    (await handleWorkouts(req("GET", "zzz", null), { auth, db })).status,
    401,
  );
});

test("a Workout saved by one Rider is returned to that Rider only", async () => {
  const db = fakeDb();
  assert.equal(
    (await handleWorkouts(req("PUT", "a", change()), { auth, db })).status,
    200,
  );
  const mine = await handleWorkouts(req("GET", "a", null), { auth, db });
  assert.deepEqual((mine.body as { workouts: unknown[] }).workouts, [change()]);
  const theirs = await handleWorkouts(req("GET", "b", null), { auth, db });
  assert.deepEqual((theirs.body as { workouts: unknown[] }).workouts, []);
});

test("a delete marker is stored and beats an older edit", async () => {
  const db = fakeDb();
  await handleWorkouts(
    req("PUT", "a", change({ deleted: true, name: "", text: "", at: NOW - 5 })),
    { auth, db },
  );
  await handleWorkouts(req("PUT", "a", change({ at: NOW - 20 })), { auth, db });
  const [row] = await db.allWorkouts("u1");
  assert.equal(row?.deleted, true);
});

test("bad changes and future times are refused", async () => {
  const db = fakeDb();
  assert.equal(
    (await handleWorkouts(req("PUT", "a", change({ id: 5 })), { auth, db }))
      .status,
    400,
  );
  assert.equal(
    (await handleWorkouts(req("PUT", "a", change({ text: 5 })), { auth, db }))
      .status,
    400,
  );
  assert.equal(
    (
      await handleWorkouts(req("PUT", "a", change({ at: NOW + 600_000 })), {
        auth,
        db,
      })
    ).status,
    422,
  );
  assert.equal(
    (await handleWorkouts(req("DELETE", "a", null), { auth, db })).status,
    405,
  );
});

test("a database failure is reported, not thrown", async () => {
  const db = {
    ...fakeDb(),
    allWorkouts: async () => {
      throw new Error("x");
    },
  };
  assert.equal(
    (await handleWorkouts(req("GET", "a", null), { auth, db })).status,
    503,
  );
});

test("the purge removes markers older than 30 days and keeps the rest", async () => {
  const db = fakeDb();
  await db.putWorkout("u1", {
    ...change({ id: "old", deleted: true, at: NOW - MARKER_MS - 1 }),
  } as StoredWorkoutRow);
  await db.putWorkout("u1", {
    ...change({ id: "new", deleted: true, at: NOW - MARKER_MS + 1000 }),
  } as StoredWorkoutRow);
  await db.putWorkout("u1", {
    ...change({ id: "live", at: NOW - MARKER_MS - 1 }),
  } as StoredWorkoutRow);
  const result = await handlePurge(
    { authorization: "Bearer s3", now: NOW },
    { db, secret: "s3" },
  );
  assert.equal(result.status, 200);
  assert.deepEqual((await db.allWorkouts("u1")).map((r) => r.id).sort(), [
    "live",
    "new",
  ]);
});

test("the purge refuses a caller without the scheduler secret", async () => {
  const db = fakeDb();
  assert.equal(
    (
      await handlePurge(
        { authorization: "Bearer no", now: NOW },
        { db, secret: "s3" },
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await handlePurge(
        { authorization: undefined, now: NOW },
        { db, secret: "s3" },
      )
    ).status,
    401,
  );
});
