import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import {
  type Durability,
  durabilityOf,
  foldRideFile,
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
import {
  noPowerResult,
  type RideResult,
  type RideResultsDb,
  resultsOfLines,
} from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) => {
    if (t === "a") return { userId: "u1" };
    if (t === "b") return { userId: "u2" };
    return null;
  },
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

let accountFtp = 276;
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
        allSettings: async () => ({ ftp: { value: accountFtp, at: 0 } }),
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

const noFtp = (lines: readonly string[]) =>
  lines.map((l) => l.replace(/"ftp":\d+,?/, ""));

const incomplete = async (w: World) => await get(w, { incomplete: "1" });

const emptyStored = (id: string, ftp: number | null, extra = {}) => ({
  ...noPowerResult(id, NOW, false, []),
  complete: true,
  lines: ["x"],
  drift: { ftp, samples: [], efforts: [], ...extra },
});

const seedAB = async (put: (r: RideResult) => Promise<void>, w: World) => {
  const bare = noFtp(await hard("a", 400, 20));
  const withFtp = await hard("b", 250, 20);
  await seedOne(w, "a", NOW - 2000, bare, 1);
  await seedOne(w, "b", NOW - 1000, withFtp, 2);
  await put(emptyStored("a", null));
  await put(emptyStored("b", 250, { effortsFtp: 250 }));
  return bare;
};

test("1455-S1 a stored Ride needs a fill only when it has drift samples", async () => {
  accountFtp = 250;
  const w = world();
  const lines = await hard("full", 250, 20);
  await seedOne(w, "full", NOW - 2000, lines, 1);
  await seedOne(w, "empty", NOW - 1000, lines, 2);
  const full = resultsOfLines("full", NOW, lines);
  const { durability: _d, ...drift } = full.drift ?? { ftp: null, samples: [] };
  await w.results.putResult("u1", { ...full, drift });
  await w.results.putResult("u1", {
    ...noPowerResult("empty", NOW, false, ["x"]),
    complete: true,
    lines: ["x"],
    drift: { ftp: 250, samples: [], efforts: [] },
  });
  assert.deepEqual(await incomplete(w), { incomplete: 1 });
  await fillAll(w);
  const [row] = await w.sql`
    select drift->'durability' as d from rider_ride_results
    where user_id = 'u1' and ride_id = 'full'`;
  assert.deepEqual(row?.d, durabilityOf(foldRideFile(lines).samples, 250));
  assert.deepEqual(await incomplete(w), { incomplete: 0 });
  const [e] = await w.sql`
    select drift ? 'durability' as has from rider_ride_results
    where user_id = 'u1' and ride_id = 'empty'`;
  assert.equal(e?.has, false);
});

test("1455-S2 a Ride with empty samples is counted by its FTP alone", async () => {
  accountFtp = 276;
  const w = world();
  await seedAB((r) => w.results.putResult("u1", r), w);
  assert.deepEqual(await incomplete(w), { incomplete: 1 });
});

test("1455-S3 no multi-Ride query selects drift, samples or lines", async () => {
  accountFtp = 200;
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
    { durability: "1" },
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
  const bare = w.texts
    .filter(
      (t) => /\bselect\b/i.test(t) && !/ride_id = \$\d+\s*$/.test(t.trim()),
    )
    .filter((t) => {
      const list = t
        .replace(/\bfrom\b[\s\S]*$/i, "")
        .replace(/lines\s+is\s+not\s+null/gi, "")
        .replace(/lines\s*=\s*'\[\]'::jsonb/gi, "");
      return /\b(samples|lines)\b/.test(list);
    });
  assert.deepEqual(bare, []);
});

test("1455-S4 without listStatus the same Rides are counted", async () => {
  accountFtp = 276;
  const w = world();
  const held = new Map<string, RideResult>();
  const results: RideResultsDb = {
    listResults: async () => [...held.values()],
    hasResult: async (_u, id) => held.has(id),
    putResult: async (_u, r) => {
      held.set(r.id, r);
    },
    removeResult: async (_u, id) => {
      held.delete(id);
    },
  };
  const bare = await seedAB((r) => results.putResult("u1", r), w);
  await seedOne(w, "c", NOW - 3000, bare, 3);
  await results.putResult("u1", emptyStored("c", null, { effortsFtp: 276 }));
  const r = await handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { incomplete: "1" },
      body: undefined,
      now: NOW,
    },
    {
      auth,
      db: w.db,
      blobs: w.blobs,
      results,
      settings: {
        allSettings: async () => ({ ftp: { value: accountFtp, at: 0 } }),
        putSetting: async () => undefined,
      },
    },
  );
  assert.deepEqual(r.body, { incomplete: 1 });
});

test("1460-S4 a stored durability without its FTP is filled again", async () => {
  accountFtp = 250;
  const w = world();
  const lines = await hard("r1", 250, 20);
  const bare = noFtp(lines);
  await seedOne(w, "r1", NOW - 4000, lines, 1);
  await w.db.putRecord("u1", {
    seq: 2,
    id: "r2",
    startedAt: NOW - 3000,
    durationSeconds: 1200,
    load: 10,
    source: "recorded",
    name: "r2",
    summary: null,
    version: 1,
    deleted: false,
    pointer: "u1/r2",
  });
  await seedOne(w, "r3", NOW - 2000, bare, 3);
  await seedOne(w, "r4", NOW - 1000, lines, 4);
  const old = (id: string, source: readonly string[]): RideResult => {
    const r = resultsOfLines(id, NOW, source);
    const d = r.drift ?? { ftp: null, samples: [] };
    const { ftp: _f, ...rest } = d.durability ?? {
      ftp: null,
      decoupling: null,
      threshold: null,
    };
    const withoutFtp: Durability = JSON.parse(JSON.stringify(rest));
    return { ...r, drift: { ...d, effortsFtp: 250, durability: withoutFtp } };
  };
  await w.results.putResult("u1", old("r1", lines));
  const r2 = old("r2", lines);
  await w.results.putResult("u1", { ...r2, lines: [] });
  const r3 = old("r3", bare);
  await w.results.putResult("u1", {
    ...r3,
    drift: {
      ...(r3.drift ?? { ftp: null, samples: [] }),
      durability: { ftp: null, decoupling: null, threshold: null },
    },
  });
  await w.results.putResult("u1", {
    ...noPowerResult("r4", NOW, false, ["x"]),
    complete: true,
    lines: ["x"],
    drift: { ftp: 250, samples: [], efforts: [] },
  });
  const { listStatus: _l, ...noStatus } = w.results;
  const fallback: World = { ...w, results: noStatus };
  assert.deepEqual(await incomplete(fallback), { incomplete: 2 });
  assert.deepEqual(await incomplete(w), { incomplete: 2 });
  await fillAll(w);
  const stored = async (id: string) =>
    (
      await w.sql`select drift->'durability' as d from rider_ride_results
        where user_id = 'u1' and ride_id = ${id}`
    )[0]?.d;
  const expected = durabilityOf(foldRideFile(lines).samples, 250);
  assert.equal(expected.ftp, 250);
  assert.deepEqual(await stored("r1"), expected);
  assert.deepEqual(await stored("r2"), expected);
  assert.deepEqual(await incomplete(w), { incomplete: 0 });
});

test("2075-S4 a past Ride is worked out again from its stored samples", async () => {
  accountFtp = 276;
  const w = world();
  const seg = (m: number, power: number, heartRate: number) =>
    Array.from({ length: m * 60 }, () => ({ power, heartRate }));
  const parts = [
    ...[124, 128, 132, 136, 140, 144, 148, 152, 156, 160].flatMap((p) =>
      seg(1, p, 120),
    ),
    ...seg(22.5, 178, 130),
    ...seg(12.5, 178, 138),
  ];
  const samples = parts.map((s, i) => ({ ts: i * 1000, ...s }));
  await w.db.putRecord("u1", {
    seq: 1,
    id: "old",
    startedAt: NOW - 1000,
    durationSeconds: 3600,
    load: 10,
    source: "recorded",
    name: "old",
    summary: null,
    version: 1,
    deleted: false,
    pointer: "u1/old",
  });
  await w.results.putResult("u1", {
    ...noPowerResult("old", NOW - 1000, false, ["x"]),
    hasPower: true,
    drift: {
      ftp: 276,
      samples,
      efforts: [],
      durability: { ftp: 276, decoupling: null, threshold: null },
    },
  });
  assert.deepEqual(await incomplete(w), { incomplete: 1 });
  assert.equal(filledOf((await call(w, "POST", { fill: "1" })).body), 1);
  const row = (
    await w.sql`select drift->'durability' as d, drift->'durabilityRule' as r
      from rider_ride_results where user_id = 'u1' and ride_id = 'old'`
  )[0];
  assert.deepEqual(row?.d, { ftp: 276, decoupling: 5.8, threshold: null });
  assert.equal(row?.r, 2);
  assert.deepEqual(await w.results.getLines?.("u1", "old"), ["x"]);
  assert.deepEqual(await incomplete(w), { incomplete: 0 });
  assert.equal(filledOf((await call(w, "POST", { fill: "1" })).body), 0);
});
