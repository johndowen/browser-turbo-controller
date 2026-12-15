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
  const texts: string[] = [];
  const sizes: number[] = [];
  let cap = Infinity;
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    texts.push(text);
    const rows = (await pg.query<Record<string, unknown>>(text, values)).rows;
    const size = JSON.stringify(rows).length;
    sizes.push(size);
    if (size > cap) throw new Error(`result of ${size} bytes is too large`);
    return rows;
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
  return {
    db,
    blobs,
    results,
    rows,
    files,
    sql,
    texts,
    sizes,
    setCap: (n: number) => {
      cap = n;
    },
  };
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

test("1427-S1 the drift answer reads under 500 KB for 200 stored Rides", async () => {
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
  await seedOne(w, "other", NOW - 1000, rec, 999, "u2");
  await fillAll(w);
  const outdoorSamples = foldRideFile(rec).samples;
  await w.results.putResult("u1", {
    id: "out",
    startedAt: NOW - 500,
    outdoor: true,
    hasPower: true,
    bests: [],
    samples: [],
    powerBands: {},
    heartRateBands: {},
    drift: { ftp: null, samples: outdoorSamples },
  });
  w.sizes.length = 0;
  const body = await get(w, { drift: "1" });
  const rides = Array.isArray(body.rides) ? body.rides : [];
  assert.equal(rides.length, 201);
  assert.deepEqual(efforts(body, "m000"), rideEfforts("m000", rec, 200));
  assert.deepEqual(efforts(body, "out"), findEfforts(outdoorSamples, 200));
  const total = w.sizes.reduce((a, b) => a + b, 0);
  const outdoorSize = JSON.stringify(outdoorSamples).length;
  assert.ok(total - outdoorSize < 500_000, `rows are ${total} bytes`);
});

test("1427-S2 no multi-Ride query selects drift, samples or lines", async () => {
  const w = world();
  const rec = await hard("a", 250, 5);
  await seedOne(w, "A", NOW - 3600_000, rec, 1);
  await seedOne(w, "B", NOW - 7200_000, rec, 2);
  await seedOne(w, "C", NOW - 9000_000, [], 3);
  await fillAll(w);
  w.texts.length = 0;
  const queries: Record<string, string>[] = [
    { bands: "1" },
    { bests: "1" },
    { bests: "1", from: "0", to: String(NOW) },
    { rideBests: "1" },
    { drift: "1" },
    { incomplete: "1" },
    { stored: "" },
    { stored: "A" },
    { ride: "A" },
  ];
  for (const q of queries) await call(w, "GET", q);
  await call(w, "POST", { fill: "1" });
  const offending = w.texts.filter((t) => {
    if (/ride_id = \$\d+\s*$/.test(t.trim())) return false;
    const select = /select([\s\S]*?)\bfrom\b/i.exec(t)?.[1] ?? "";
    const stripped = select
      .replace(
        /case when \$\d+ then jsonb_build_object[\s\S]*?end\s+[a]s\s+drift,/,
        "",
      )
      .replace(/'\[\]'::jsonb\s+[a]s\s+samples/, "")
      .replace(/drift\s*->>?\s*'\w+'/g, "")
      .replace(
        /\(drift is not null and drift \? 'efforts' and lines is not null\)/g,
        "",
      )
      .replace(/coalesce\(lines = '\[\]'::jsonb, false\)/g, "")
      .replace(/lines (is not null|= '\[\]'::jsonb)/g, "")
      .replace(/jsonb_build_object/g, "")
      .replace(/'(ftp|efforts|samples)'/g, "");
    return /\b(drift|samples|lines)\b/.test(stripped);
  });
  assert.deepEqual(offending, []);
});

test("1427-S3 the drift answer survives a 4 MB cap for 63 Rides", async () => {
  const w = world();
  const rec = await hard("big", 250, 60);
  const day = 86_400_000 * 0.6;
  for (let i = 0; i < 63; i++)
    await seedOne(
      w,
      `r${String(i).padStart(2, "0")}`,
      NOW - (i + 1) * day,
      rec,
      i + 1,
    );
  await fillAll(w);
  w.setCap(4_000_000);
  const body = await get(w, { drift: "1" });
  const rides = Array.isArray(body.rides) ? body.rides : [];
  assert.equal(rides.length, 63);
  const got = rides.flatMap((r) =>
    isBody(r) && Array.isArray(r.efforts)
      ? [{ startedAt: num(r.startedAt), efforts: r.efforts }]
      : [],
  );
  const expected = Array.from({ length: 63 }, (_, i) => ({
    startedAt: NOW - (i + 1) * day,
    efforts: rideEfforts(`r${i}`, rec, 200),
  }));
  const today = new Date(NOW).toISOString().slice(0, 10);
  const limits = bandLimits(got, today);
  assert.deepEqual(limits, bandLimits(expected, today));
  assert.ok(limits.some((b) => b.seconds !== null));
});
