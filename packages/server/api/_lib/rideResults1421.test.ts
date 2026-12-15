import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import {
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import { neonRideResultsDb } from "./db.js";
import type { Sql } from "./neonRideFiles.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import { resultsOfLines } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

const world = () => {
  const pg = new PGlite();
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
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
    list: async () =>
      [...files.keys()].map((pathname) => ({ pathname, uploadedAt: 0 })),
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const results = neonRideResultsDb("postgres://none", sql);
  return { db, blobs, results, rows, files, sql };
};
type World = ReturnType<typeof world>;

const call = (
  w: World,
  method: string,
  query: Record<string, string>,
  body?: unknown,
  token = "a",
) =>
  handleRideRecords(
    { method, authorization: `Bearer ${token}`, query, body, now: NOW },
    { auth, db: w.db, blobs: w.blobs, results: w.results },
  );

const hard = async (id: string, ftp = 250) => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Hard",
    text: "Hard\n-5m 100%",
    ftp,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 300; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return files.read(id);
};

type Body = Record<string, unknown>;
const isBody = (v: unknown): v is Body => typeof v === "object" && v !== null;
const num = (v: unknown): number => (typeof v === "number" ? v : -1);
const get = async (w: World, query: Record<string, string>, token = "a") => {
  const r = await call(w, "GET", query, undefined, token);
  assert.equal(r.status, 200);
  const parsed: unknown = JSON.parse(JSON.stringify(r.body));
  assert.ok(isBody(parsed));
  return parsed;
};
const filledOf = (body: unknown): number =>
  isBody(body) ? num(body.filled) : -1;

test("1421-S1 a Ride filled without its recording is worked out by the next fill once the recording is stored", async () => {
  const w = world();
  const lines = await hard("late");
  const startedAt = NOW - 4 * DAY;
  for (const id of ["late", "gone"]) {
    await w.db.putRecord("u1", {
      seq: id === "late" ? 1 : 2,
      id,
      startedAt,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      summary: null,
      version: 1,
      deleted: false,
      pointer: `u1/${id}`,
    });
  }
  const fillAll = async () => {
    let total = 0;
    for (let i = 0; i < 5; i++) {
      const r = await call(w, "POST", { fill: "1" });
      const n = filledOf(r.body);
      total += n;
      if (n === 0) break;
    }
    return total;
  };
  await fillAll();
  assert.equal((await get(w, { incomplete: "1" })).incomplete, 0);
  await w.blobs.put("u1/late", gzipSync(JSON.stringify(lines)));
  assert.equal((await get(w, { incomplete: "1" })).incomplete, 1);
  assert.equal(await fillAll(), 1);
  assert.equal((await get(w, { incomplete: "1" })).incomplete, 0);
  const got = await w.results.getResult?.("u1", "late");
  const want = resultsOfLines("late", startedAt, lines);
  assert.equal(got?.hasPower, true);
  assert.deepEqual(got?.bests, want.bests);
  assert.deepEqual(got?.powerBands, want.powerBands);
  assert.deepEqual(got?.heartRateBands, want.heartRateBands);
  assert.ok((got?.drift?.samples.length ?? 0) > 0);
  const gone = await w.results.getResult?.("u1", "gone");
  assert.equal(gone?.noRecording, true);
  assert.equal(filledOf((await call(w, "POST", { fill: "1" })).body), 0);
});
