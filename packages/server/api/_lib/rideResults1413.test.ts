import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResult, RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;

const world = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const results = new Map<string, RideResult>();
  const db: RideRecordsDb = {
    listRecords: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRecord: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    putRecord: async (u, row) => {
      rows.set(`${u}/${row.id}`, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const resultsDb: RideResultsDb = {
    listResults: async (u) =>
      [...results]
        .filter(([k]) => k.startsWith(`${u}/`))
        .map(([, v]) => v)
        .sort((x, y) => (x.id < y.id ? -1 : 1)),
    hasResult: async (u, id) => results.has(`${u}/${id}`),
    putResult: async (u, r) => {
      results.set(`${u}/${r.id}`, r);
    },
    removeResult: async (u, id) => {
      results.delete(`${u}/${id}`);
    },
  };
  return { db, blobs, resultsDb, files, rows };
};
type World = ReturnType<typeof world>;

const call = (
  w: World,
  method: string,
  token: string,
  query: Record<string, string>,
  body?: unknown,
  withResults = true,
) =>
  handleRideRecords(
    { method, authorization: `Bearer ${token}`, query, body, now: NOW },
    {
      auth,
      db: w.db,
      blobs: w.blobs,
      ...(withResults ? { results: w.resultsDb } : {}),
    },
  );

const seed = async (w: World, id: string, file: "good" | "none" | "bad") => {
  const startedAt = 1_700_000_000_000;
  await w.db.putRecord("u1", {
    id,
    startedAt,
    durationSeconds: 600,
    load: 10,
    source: "recorded",
    name: id,
    version: 1,
    deleted: false,
    pointer: `p/${id}`,
  });
  if (file === "bad") w.files.set(`p/${id}`, new Uint8Array([1, 2, 3]));
  if (file === "good")
    w.files.set(
      `p/${id}`,
      gzipSync(Buffer.from(JSON.stringify([`{"kind":"start","id":"${id}"}`]))),
    );
  await w.resultsDb.putResult("u1", {
    id,
    startedAt,
    outdoor: false,
    hasPower: false,
    bests: [],
    samples: [],
    powerBands: {},
    heartRateBands: {},
    drift: { ftp: null, samples: [] },
    complete: false,
  });
};
const incomplete = async (w: World) =>
  JSON.parse(
    JSON.stringify((await call(w, "GET", "a", { incomplete: "1" })).body),
  ).incomplete;
const fill = async (w: World) =>
  JSON.parse(
    JSON.stringify(
      (await call(w, "POST", "a", { fill: "1", limit: "20" })).body,
    ),
  ).filled;

test("1413-S1 the fill completes old Rides, marks Rides with no or an unreadable recording as done, then returns 0", async () => {
  const w = world();
  for (let i = 0; i < 25; i++) await seed(w, `g${i}`, "good");
  for (let i = 0; i < 3; i++) await seed(w, `n${i}`, "none");
  await seed(w, "bad", "bad");
  assert.equal(await incomplete(w), 29);
  assert.equal(await fill(w), 20);
  assert.equal(await fill(w), 9);
  assert.equal(await fill(w), 0);
  assert.equal(await incomplete(w), 0);
  const index = JSON.parse(
    JSON.stringify((await call(w, "GET", "a", { stored: "" })).body),
  );
  assert.equal(index.ids.length, 25);
  assert.deepEqual(index.missing.map((m: { id: string }) => m.id).sort(), [
    "bad",
    "n0",
    "n1",
    "n2",
  ]);
  assert.ok(
    index.missing.every((m: { preparing?: boolean }) => m.preparing !== true),
  );
});

test("1413-S2 the account counts incomplete Rides without those marked as having no recording, and the index says they are being prepared", async () => {
  const w = world();
  await seed(w, "a", "good");
  await seed(w, "b", "good");
  await seed(w, "c", "none");
  await call(w, "POST", "a", { fill: "1", limit: "1" });
  assert.equal(await incomplete(w), 2);
  const index = JSON.parse(
    JSON.stringify((await call(w, "GET", "a", { stored: "" })).body),
  );
  const prepared = index.missing.filter(
    (m: { preparing?: boolean }) => m.preparing === true,
  );
  assert.equal(prepared.length, 2);
  await fill(w);
  assert.equal(await incomplete(w), 0);
});
