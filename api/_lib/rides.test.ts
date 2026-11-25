import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import type { Auth } from "./auth.js";
import {
  handlePurgeRideFiles,
  handleRides,
  ORPHAN_GRACE_MS,
  type RideBlobs,
  type RideRow,
  type RidesDb,
} from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;
const fakes = (opts: { failRow?: boolean } = {}) => {
  const rows = new Map<string, RideRow>();
  const tombstones = new Set<string>();
  const files = new Map<string, { data: Uint8Array; at: number }>();
  const db: RidesDb = {
    listRides: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRide: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    insertRide: async (u, row) => {
      if (opts.failRow) throw new Error("db down");
      if (!rows.has(`${u}/${row.id}`)) rows.set(`${u}/${row.id}`, row);
    },
    allPointers: async () => [...rows.values()].map((r) => r.pointer),
    deleteRide: async (u, id) => {
      rows.delete(`${u}/${id}`);
    },
    markDeleted: async (u, id) => {
      tombstones.add(`${u}/${id}`);
    },
    listDeleted: async (u) =>
      [...tombstones]
        .filter((k) => k.startsWith(`${u}/`))
        .map((k) => k.slice(u.length + 1)),
  };
  const blobs: RideBlobs = {
    put: async (p, data) => {
      files.set(p, { data, at: NOW });
    },
    get: async (p) => files.get(p)?.data ?? null,
    list: async () =>
      [...files].map(([pathname, f]) => ({ pathname, uploadedAt: f.at })),
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  return { rows, files, tombstones, db, blobs };
};
const req = (
  method: string,
  token: string | undefined,
  body: unknown,
  id?: string,
) => ({
  method,
  authorization: token ? `Bearer ${token}` : undefined,
  query: { id },
  body,
  now: NOW,
});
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

test("a request without a valid token is refused", async () => {
  const f = fakes();
  for (const t of [undefined, "zzz"])
    assert.equal(
      (await handleRides(req("GET", t, null), { auth, ...f })).status,
      401,
    );
  assert.equal(
    (await handleRides(req("PUT", "zzz", ride()), { auth, ...f })).status,
    401,
  );
});

test("an uploaded Ride lists and downloads its full file", async () => {
  const f = fakes();
  const d = { auth, db: f.db, blobs: f.blobs };
  assert.equal((await handleRides(req("PUT", "a", ride()), d)).status, 200);
  const list = await handleRides(req("GET", "a", null), d);
  assert.deepEqual(list.body, {
    rides: [
      {
        id: "r1",
        startedAt: NOW - 10_000,
        durationSeconds: 600,
        load: 42,
        source: "power",
        name: "Sweet",
      },
    ],
    deleted: [],
  });
  const file = await handleRides(req("GET", "a", null, "r1"), d);
  assert.deepEqual(file.body, { lines: ['{"ts":1}', '{"ts":2}'] });
  const stored = [...f.files.values()][0]?.data;
  assert.ok(stored && gunzipSync(stored).length > 0, "stored compressed");
});

test("uploading the same Ride again creates no duplicate and changes nothing", async () => {
  const f = fakes();
  const d = { auth, db: f.db, blobs: f.blobs };
  await handleRides(req("PUT", "a", ride()), d);
  await handleRides(req("PUT", "a", ride({ name: "Changed", lines: [] })), d);
  assert.equal(f.rows.size, 1);
  assert.equal(f.files.size, 1);
  assert.equal([...f.rows.values()][0]?.name, "Sweet");
});

test("a failure between the file and the row leaves no row, and a retry completes", async () => {
  const bad = fakes({ failRow: true });
  const res = await handleRides(req("PUT", "a", ride()), {
    auth,
    db: bad.db,
    blobs: bad.blobs,
  });
  assert.equal(res.status, 503);
  assert.equal(bad.rows.size, 0);
  assert.equal(bad.files.size, 1);
  const good = fakes();
  good.files.set([...bad.files.keys()][0] as string, {
    data: new Uint8Array(),
    at: NOW,
  });
  await handleRides(req("PUT", "a", ride()), {
    auth,
    db: good.db,
    blobs: good.blobs,
  });
  assert.equal(good.rows.size, 1);
  assert.equal(good.files.size, 1);
});

test("a Rider cannot reach another Rider's Ride or file", async () => {
  const f = fakes();
  const d = { auth, db: f.db, blobs: f.blobs };
  await handleRides(req("PUT", "a", ride()), d);
  assert.equal((await handleRides(req("GET", "b", null, "r1"), d)).status, 404);
  assert.deepEqual((await handleRides(req("GET", "b", null), d)).body, {
    rides: [],
    deleted: [],
  });
  await handleRides(req("PUT", "b", ride({ name: "Theirs" })), d);
  assert.equal(f.rows.size, 2);
  assert.equal(f.rows.get("u1/r1")?.name, "Sweet");
});

test("bad and future Rides are rejected", async () => {
  const f = fakes();
  const d = { auth, db: f.db, blobs: f.blobs };
  assert.equal(
    (await handleRides(req("PUT", "a", ride({ id: "../x" })), d)).status,
    400,
  );
  assert.equal(
    (await handleRides(req("PUT", "a", ride({ lines: [1] })), d)).status,
    400,
  );
  assert.equal(
    (
      await handleRides(
        req("PUT", "a", ride({ startedAt: NOW + 3_600_000 })),
        d,
      )
    ).status,
    422,
  );
  assert.equal(f.files.size, 0);
});

test("the cleanup removes old orphan files and no file that has a row", async () => {
  const f = fakes();
  await handleRides(req("PUT", "a", ride()), {
    auth,
    db: f.db,
    blobs: f.blobs,
  });
  f.files.set("rides/u1/orphan.json.gz", {
    data: new Uint8Array(),
    at: NOW - ORPHAN_GRACE_MS - 1,
  });
  f.files.set("rides/u1/fresh.json.gz", { data: new Uint8Array(), at: NOW });
  const purge = (authorization: string | undefined) =>
    handlePurgeRideFiles(
      { authorization, now: NOW },
      { db: f.db, blobs: f.blobs, secret: "s" },
    );
  assert.equal((await purge("Bearer nope")).status, 401);
  assert.deepEqual((await purge("Bearer s")).body, { removed: 1 });
  assert.deepEqual([...f.files.keys()].sort(), [
    "rides/u1/fresh.json.gz",
    "rides/u1/r1.json.gz",
  ]);
});

test("the Rider's delete removes the row and the blob, records the deletion, and repeating it changes nothing", async () => {
  const f = fakes();
  await handleRides(req("PUT", "a", ride()), { auth, ...f });
  const first = await handleRides(req("DELETE", "a", undefined, "r1"), {
    auth,
    ...f,
  });
  const again = await handleRides(req("DELETE", "a", undefined, "r1"), {
    auth,
    ...f,
  });
  assert.equal(first.status, 200);
  assert.deepEqual(again, first);
  assert.equal(f.rows.size, 0);
  assert.equal(f.files.size, 0);
  assert.deepEqual([...f.tombstones], ["u1/r1"]);
});

test("A test shows the server's delete refuses a signed-out caller and another account's caller, and does not reveal whether the Ride exists", async () => {
  const f = fakes();
  await handleRides(req("PUT", "a", ride()), { auth, ...f });
  const signedOut = await handleRides(
    req("DELETE", undefined, undefined, "r1"),
    { auth, ...f },
  );
  const badToken = await handleRides(req("DELETE", "zzz", undefined, "r1"), {
    auth,
    ...f,
  });
  const other = await handleRides(req("DELETE", "b", undefined, "r1"), {
    auth,
    ...f,
  });
  const missing = await handleRides(req("DELETE", "b", undefined, "nope"), {
    auth,
    ...f,
  });
  assert.equal(signedOut.status, 401);
  assert.equal(badToken.status, 401);
  assert.deepEqual(other, missing);
  assert.equal(f.rows.size, 1);
  assert.equal(f.files.size, 1);
});

test("a deleted Ride is listed as deleted, not listed as a Ride, not downloadable and not stored again by an upload", async () => {
  const f = fakes();
  await handleRides(req("PUT", "a", ride()), { auth, ...f });
  await handleRides(req("DELETE", "a", undefined, "r1"), { auth, ...f });
  const list = await handleRides(req("GET", "a", undefined), { auth, ...f });
  assert.deepEqual(list.body, { rides: [], deleted: ["r1"] });
  assert.equal(
    (await handleRides(req("GET", "a", undefined, "r1"), { auth, ...f }))
      .status,
    404,
  );
  const put = await handleRides(req("PUT", "a", ride()), { auth, ...f });
  assert.equal(put.status, 200);
  assert.equal(f.rows.size, 0);
  assert.equal(f.files.size, 0);
});
