import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import {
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

const efforts = (b: Body, id: string): unknown => {
  const rides = Array.isArray(b.rides) ? b.rides : [];
  const ride = rides.find((r) => isBody(r) && r.id === id);
  return isBody(ride) ? ride.efforts : undefined;
};

const noFtp = (lines: readonly string[]) =>
  lines.map((l) => l.replace(/"ftp":\d+,?/, ""));

const storedEfforts = async (w: World, id: string) => {
  const [row] = await w.sql`
    select drift->'efforts' as efforts from rider_ride_results
    where user_id = 'u1' and ride_id = ${id}`;
  return row?.efforts;
};

test("1430-S1 a Ride whose recording has no FTP stores and sends its efforts at the account FTP", async () => {
  accountFtp = 276;
  const w = world();
  const rec = noFtp(await hard("a", 400, 20));
  await seedOne(w, "a", NOW - 1000, rec, 1);
  await fillAll(w);
  const expected = findEfforts(foldRideFile(rec).samples, 276);
  assert.ok(expected.length > 0);
  assert.deepEqual(await storedEfforts(w, "a"), expected);
  w.texts.length = 0;
  const body = await get(w, { drift: "1" });
  assert.deepEqual(efforts(body, "a"), expected);
  const rows = await w.sql`
    select drift from rider_ride_results where user_id = 'u1'`;
  assert.ok(rows.length > 0);
  const listed = await w.results.listResults("u1", {
    samples: false,
    drift: "efforts",
  });
  assert.deepEqual(listed[0]?.drift?.samples, []);
});

test("1430-S2 a changed account FTP reworks the efforts of Rides with no FTP only", async () => {
  accountFtp = 276;
  const w = world();
  const bare = noFtp(await hard("a", 400, 20));
  const withFtp = await hard("b", 400, 20);
  await seedOne(w, "a", NOW - 2000, bare, 1);
  await seedOne(w, "b", NOW - 1000, withFtp, 2);
  await fillAll(w);
  const keptAt250 = await storedEfforts(w, "b");
  assert.deepEqual(keptAt250, rideEfforts("b", withFtp, 276));
  accountFtp = 300;
  await fillAll(w);
  assert.deepEqual(
    await storedEfforts(w, "a"),
    findEfforts(foldRideFile(bare).samples, 300),
  );
  assert.deepEqual(await storedEfforts(w, "b"), keptAt250);
  assert.ok(findEfforts(foldRideFile(bare).samples, 300).length > 0);
});

test("1430-S3 the drift query returns under 500 KB for 200 Rides, half with no FTP", async () => {
  accountFtp = 276;
  const w = world();
  const rec = await hard("big", 400, 60);
  const bare = noFtp(rec);
  for (let i = 0; i < 200; i++)
    await seedOne(
      w,
      `m${String(i).padStart(3, "0")}`,
      NOW - (i + 1) * 3600_000,
      i % 2 === 0 ? bare : rec,
      i + 1,
    );
  await fillAll(w);
  w.sizes.length = 0;
  const body = await get(w, { drift: "1" });
  assert.equal(Array.isArray(body.rides) ? body.rides.length : 0, 200);
  assert.deepEqual(
    efforts(body, "m000"),
    findEfforts(foldRideFile(bare).samples, 276),
  );
  assert.deepEqual(efforts(body, "m001"), rideEfforts("m001", rec, 276));
  const total = w.sizes.reduce((a, b) => a + b, 0);
  assert.ok(total < 500_000, `rows are ${total} bytes`);
});
