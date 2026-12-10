import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import { handlePlans, type PlansDb, type StoredPlanRow } from "./plans.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;
const fakeDb = () => {
  const rows = new Map<string, StoredPlanRow>();
  const db: PlansDb = {
    allPlans: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    putPlan: async (u, row) => {
      const have = rows.get(`${u}/${row.id}`);
      if (!have || row.at > have.at) rows.set(`${u}/${row.id}`, row);
    },
    purgePlanMarkers: async () => 0,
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
  id: "2026-12-01",
  deleted: false,
  name: "Sweet",
  text: "5m 100%",
  load: 42,
  at: NOW - 10,
  ...over,
});

test("a request without a valid token is refused", async () => {
  const db = fakeDb();
  assert.equal(
    (await handlePlans(req("GET", undefined, null), { auth, db })).status,
    401,
  );
  assert.equal(
    (await handlePlans(req("GET", "zzz", null), { auth, db })).status,
    401,
  );
});

test("a plan is returned to its Rider only, with its copy and load", async () => {
  const db = fakeDb();
  await handlePlans(req("PUT", "a", change()), { auth, db });
  const mine = await handlePlans(req("GET", "a", null), { auth, db });
  assert.deepEqual((mine.body as { plans: unknown[] }).plans, [change()]);
  const theirs = await handlePlans(req("GET", "b", null), { auth, db });
  assert.deepEqual((theirs.body as { plans: unknown[] }).plans, []);
});

test("a delete marker beats an older edit and clears the copy", async () => {
  const db = fakeDb();
  await handlePlans(req("PUT", "a", change({ deleted: true, at: NOW - 5 })), {
    auth,
    db,
  });
  await handlePlans(req("PUT", "a", change({ at: NOW - 20 })), { auth, db });
  const [row] = await db.allPlans("u1");
  assert.deepEqual(
    row,
    change({ deleted: true, name: "", text: "", load: null, at: NOW - 5 }),
  );
});

test("bad dates, bad changes and future times are refused", async () => {
  const db = fakeDb();
  for (const over of [{ id: "tomorrow" }, { text: 5 }, { load: "x" }])
    assert.equal(
      (await handlePlans(req("PUT", "a", change(over)), { auth, db })).status,
      400,
    );
  assert.equal(
    (
      await handlePlans(req("PUT", "a", change({ at: NOW + 600_000 })), {
        auth,
        db,
      })
    ).status,
    422,
  );
});
