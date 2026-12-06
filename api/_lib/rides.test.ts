import assert from "node:assert/strict";
import { test } from "node:test";
import {
  handlePurgeRideFiles,
  ORPHAN_GRACE_MS,
  type RideBlobs,
  type RideRow,
  type RidesDb,
} from "./rides.js";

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
test("the cleanup removes old orphan files and no file that has a row", async () => {
  const f = fakes();
  await f.db.insertRide("u1", {
    id: "r1",
    startedAt: NOW - 10_000,
    durationSeconds: 600,
    load: 42,
    source: "power",
    name: "Sweet",
    pointer: "rides/u1/r1.json.gz",
  });
  f.files.set("rides/u1/r1.json.gz", { data: new Uint8Array(), at: NOW });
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
