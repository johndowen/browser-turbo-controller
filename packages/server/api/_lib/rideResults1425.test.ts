import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import {
  bandLimits,
  findEfforts,
  foldRideFile,
  memoryRideFileStore,
  Ride,
  rideEfforts,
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
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_800_000_000_000;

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
    {
      auth,
      db: w.db,
      blobs: w.blobs,
      results: w.results,
      settings: {
        allSettings: async () => ({ ftp: { value: 200, at: 0 } }),
        putSetting: async () => undefined,
      },
    },
  );

const hard = async (id: string, ftp = 250, minutes = 5) => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Hard",
    text: `Hard\n-${minutes}m 100%`,
    ftp,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < minutes * 60; i++) {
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

const seedOne = async (
  w: World,
  id: string,
  at: number,
  lines: readonly string[],
  seq: number,
  user = "u1",
) => {
  await w.db.putRecord(user, {
    seq,
    id,
    startedAt: at,
    durationSeconds: 3600,
    load: 10,
    source: "recorded",
    name: id,
    summary: null,
    version: 1,
    deleted: false,
    pointer: `${user}/${id}`,
  });
  await w.blobs.put(`${user}/${id}`, gzipSync(JSON.stringify(lines)));
};

const fillAll = async (w: World) => {
  for (let i = 0; i < 100; i++)
    if (filledOf((await call(w, "POST", { fill: "1" })).body) === 0) return;
};

const efforts = (b: Body, id: string): unknown => {
  const rides = Array.isArray(b.rides) ? b.rides : [];
  const ride = rides.find((r) => isBody(r) && r.id === id);
  return isBody(ride) ? ride.efforts : undefined;
};

test("1425-S1 the drift answer covers every Ride in the window and the hold equals the recordings", async () => {
  const w = world();
  const variants = [60, 62, 64, 66].map((m) => ({ m }));
  const recordings = new Map<number, readonly string[]>();
  for (const v of variants)
    recordings.set(v.m, await hard(`v${v.m}`, 250, v.m));
  const lines = new Map<string, readonly string[]>();
  for (let i = 0; i < 40; i++) {
    const id = `r${String(i).padStart(2, "0")}`;
    const rec = recordings.get([60, 62, 64, 66][i % 4] ?? 60) ?? [];
    lines.set(id, rec);
    await seedOne(w, id, NOW - (i + 1) * 3600_000, rec, i + 1);
  }
  await seedOne(w, "other", NOW - 1000, recordings.get(60) ?? [], 99, "u2");
  await fillAll(w);
  const body = await get(w, { drift: "1" });
  const rides = Array.isArray(body.rides) ? body.rides : [];
  assert.equal(rides.length, 40);
  const expected = [...lines].map(([id, l]) => ({
    startedAt: NOW - (Number(id.slice(1)) + 1) * 3600_000,
    efforts: rideEfforts(id, l, 200),
  }));
  const got = rides.flatMap((r) =>
    isBody(r) && Array.isArray(r.efforts)
      ? [{ startedAt: num(r.startedAt), efforts: r.efforts }]
      : [],
  );
  const today = new Date(NOW).toISOString().slice(0, 10);
  assert.deepEqual(bandLimits(got, today), bandLimits(expected, today));
  assert.ok(bandLimits(expected, today).some((b) => b.seconds !== null));
  assert.ok(
    findEfforts(foldRideFile(recordings.get(60) ?? []).samples, 250).length > 0,
  );
});

test("1425-S2 the drift answer is small and carries no per-second samples", async () => {
  const w = world();
  const rec = await hard("big", 250, 60);
  for (let i = 0; i < 200; i++)
    await seedOne(
      w,
      `m${String(i).padStart(3, "0")}`,
      NOW - (i + 1) * 3600_000,
      rec,
      i + 1,
    );
  await fillAll(w);
  const r = await call(w, "GET", { drift: "1" });
  const text = JSON.stringify(r.body);
  assert.ok(text.length < 200_000, `body is ${text.length} bytes`);
  const parsed: unknown = JSON.parse(text);
  assert.ok(isBody(parsed));
  const body = parsed;
  const rides = Array.isArray(body.rides) ? body.rides : [];
  assert.equal(rides.length, 200);
  for (const ride of rides) {
    assert.ok(isBody(ride));
    assert.deepEqual(Object.keys(ride).sort(), [
      "efforts",
      "id",
      "outdoor",
      "startedAt",
    ]);
  }
});

test("1425-S3 a Ride stored before this change is worked out by the next fill", async () => {
  const w = world();
  const rec = await hard("old", 250, 10);
  await seedOne(w, "A", NOW - 3600_000, rec, 1);
  await seedOne(w, "B", NOW - 7200_000, rec, 2);
  await seedOne(w, "C", NOW - 9000_000, [], 3);
  await seedOne(w, "D", NOW - 10800_000, rec, 4);
  await fillAll(w);
  const old = (id: string) =>
    w.results.getResult?.("u1", id) ?? Promise.resolve(null);
  for (const id of ["A", "B"]) {
    const held = await old(id);
    assert.ok(held?.drift);
    await w.results.putResult("u1", {
      ...held,
      lines: id === "A" ? (held.lines ?? []) : [],
      drift: { ftp: held.drift.ftp, samples: held.drift.samples },
    });
  }
  await w.blobs.remove(["u1/B", "u1/C"]);
  const dRow = await w.db.getRecord("u1", "D");
  assert.ok(dRow);
  await w.db.putRecord("u1", {
    ...dRow,
    deleted: true,
    seq: 9,
  });
  assert.ok(num((await get(w, { incomplete: "1" })).incomplete) >= 2);
  await fillAll(w);
  assert.equal(num((await get(w, { incomplete: "1" })).incomplete), 0);
  assert.equal(filledOf((await call(w, "POST", { fill: "1" })).body), 0);
  const body = await get(w, { drift: "1" });
  const want = findEfforts(foldRideFile(rec).samples, 250);
  assert.ok(want.length > 0);
  assert.deepEqual(efforts(body, "A"), want);
  assert.deepEqual(efforts(body, "B"), want);
  assert.deepEqual(efforts(body, "C"), []);
  assert.equal(efforts(body, "D"), undefined);
});
