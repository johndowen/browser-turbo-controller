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
import { noPowerResult, resultsOfLines } from "./rideResults.js";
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

const upload = async (
  w: World,
  id: string,
  age: number,
  token = "a",
  lines?: readonly string[],
) => {
  const l = lines ?? (await hard(id));
  const r = await call(
    w,
    "PUT",
    {},
    {
      id,
      startedAt: NOW - age * DAY,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      lines: l,
    },
    token,
  );
  assert.equal(r.status, 200);
  return { id, startedAt: NOW - age * DAY, lines: l };
};

type Body = Record<string, unknown>;
const isBody = (v: unknown): v is Body => typeof v === "object" && v !== null;
const rowsOf = (v: unknown): Body[] =>
  Array.isArray(v) ? v.filter(isBody) : [];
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
const watts = (b: Record<string, number>) =>
  Object.values(b).reduce((a, v) => a + v, 0);

test("1418-S1 the bands answer lists an uploaded and a filled Ride with powerBands equal to resultsOfLines", async () => {
  const w = world();
  const up = await upload(w, "up", 3);
  const lines = await hard("fi");
  const startedAt = NOW - 5 * DAY;
  await w.blobs.put("u1/fi", gzipSync(JSON.stringify(lines)));
  await w.db.putRecord("u1", {
    seq: 9,
    id: "fi",
    startedAt,
    durationSeconds: 300,
    load: 10,
    source: "recorded",
    name: "fi",
    summary: null,
    version: 1,
    deleted: false,
    pointer: "u1/fi",
  });
  await call(w, "POST", { fill: "1" });
  const bands = rowsOf((await get(w, { bands: "1" })).rides);
  for (const [id, ls, at] of [
    ["up", up.lines, up.startedAt],
    ["fi", lines, startedAt],
  ] as const) {
    const got = bands.find((b) => b.id === id);
    const want = resultsOfLines(id, at, ls);
    assert.equal(got?.hasPower, true, id);
    assert.ok(Object.keys(want.powerBands).length > 0);
    assert.deepEqual(got?.powerBands, want.powerBands, id);
    const gotBands = isBody(got?.powerBands) ? got.powerBands : {};
    assert.equal(
      watts(
        Object.fromEntries(
          Object.entries(gotBands).map(([k, v]) => [k, num(v)]),
        ),
      ),
      want.samples.length,
      id,
    );
  }
});

test("1418-S2 bests, rideBests and drift answer for the first Rider only", async () => {
  const w = world();
  const a = await upload(w, "a1", 3);
  await upload(w, "b1", 3, "b");
  const want = resultsOfLines(a.id, a.startedAt, a.lines);
  const bests = await get(w, {
    bests: "1",
    from: String(a.startedAt - DAY),
    to: String(a.startedAt + DAY),
  });
  assert.equal(
    rowsOf(bests.bests).some((b) => b.seconds === 5),
    true,
  );
  assert.equal(bests.uncounted, 0);
  const rb = rowsOf((await get(w, { rideBests: "1" })).rides);
  assert.deepEqual(
    rb.map((r) => r.id),
    ["a1"],
  );
  assert.deepEqual(rb[0]?.bests, want.bests);
  const dr = rowsOf((await get(w, { drift: "1" })).rides);
  const drift = isBody(dr[0]?.drift) ? dr[0].drift : {};
  assert.deepEqual(
    dr.map((r) => r.id),
    ["a1"],
  );
  assert.ok(rowsOf(drift.samples).length > 0);
  assert.equal(drift.ftp, want.drift?.ftp);
});

test("1418-S3 the fill finishes in at most 3 calls and keeps a good stored row whose copy cannot be read", async () => {
  const w = world();
  const lines = await hard("x");
  const ids: string[] = [];
  for (let i = 0; i < 25; i++) {
    const id = `r${String(i).padStart(2, "0")}`;
    ids.push(id);
    await w.db.putRecord("u1", {
      seq: i + 1,
      id,
      startedAt: NOW - (i + 1) * DAY,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      summary: null,
      version: 1,
      deleted: false,
      pointer: `u1/${id}`,
    });
    if (i >= 2 && i !== 2)
      await w.blobs.put(`u1/${id}`, gzipSync(JSON.stringify(lines)));
    if (i === 2) await w.blobs.put(`u1/${id}`, new Uint8Array([1, 2, 3]));
  }
  const good = resultsOfLines("r02", NOW - 3 * DAY, lines);
  await w.results.putResult("u1", {
    ...good,
    drift: undefined,
    lines: undefined,
    complete: undefined,
  });
  await w.sql`update rider_ride_results set drift = null, lines = null where ride_id = 'r02'`;
  await w.results.putResult("u1", {
    ...noPowerResult("r03", NOW - 4 * DAY, false),
  });
  await w.sql`update rider_ride_results set drift = null, lines = null where ride_id = 'r03'`;
  await w.db.putRecord("u1", {
    seq: 99,
    id: "gone",
    startedAt: NOW - DAY,
    durationSeconds: 1,
    load: null,
    source: "recorded",
    name: "gone",
    summary: null,
    version: 2,
    deleted: true,
    pointer: "u1/gone",
  });
  await w.results.putResult("u1", resultsOfLines("gone", NOW - DAY, lines));

  let calls = 0;
  let filled = 0;
  do {
    const r = await call(w, "POST", { fill: "1", limit: "20" });
    filled = filledOf(r.body);
    calls += 1;
  } while (filled >= 20 && calls < 5);
  assert.ok(calls <= 3, `fill calls ${calls}`);
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
  const last = await call(w, "POST", { fill: "1", limit: "20" });
  assert.equal(filledOf(last.body), 0);
  const list = await w.results.listResults("u1");
  assert.equal(
    list.some((r) => r.id === "gone"),
    false,
  );
  assert.deepEqual(list.find((r) => r.id === "r02")?.bests, good.bests);
  assert.equal(list.find((r) => r.id === "r02")?.hasPower, true);
  assert.deepEqual(
    list.find((r) => r.id === "r03")?.bests,
    resultsOfLines("r03", NOW, lines).bests,
  );
  for (const id of ["r00", "r01"]) {
    assert.equal(list.find((r) => r.id === id)?.hasPower, false);
    assert.equal(list.find((r) => r.id === id)?.noRecording, true);
  }
});

test("1418-S4 every method and answer returns what putResult stored", async () => {
  const w = world();
  const lines = await hard("p");
  const full = resultsOfLines("p", NOW - 2 * DAY, lines);
  assert.ok(full.samples.length > 0);
  await w.db.putRecord("u1", {
    seq: 1,
    id: "p",
    startedAt: full.startedAt,
    durationSeconds: 300,
    load: 10,
    source: "recorded",
    name: "p",
    summary: null,
    version: 1,
    deleted: false,
    pointer: "u1/p",
  });
  await w.results.putResult("u1", full);
  const [back] = await w.results.listResults("u1");
  assert.deepEqual(back?.samples, full.samples);
  assert.deepEqual(back?.powerBands, full.powerBands);
  assert.deepEqual(back?.heartRateBands, full.heartRateBands);
  assert.deepEqual(back?.bests, full.bests);
  assert.deepEqual(back?.drift, full.drift);
  assert.equal(await w.results.hasResult("u1", "p"), true);
  assert.deepEqual(await w.results.getLines?.("u1", "p"), lines);
  const bands = rowsOf((await get(w, { bands: "1" })).rides);
  assert.deepEqual(bands[0]?.powerBands, full.powerBands);
  assert.deepEqual(
    rowsOf((await get(w, { rideBests: "1" })).rides)[0]?.bests,
    full.bests,
  );
  assert.equal(rowsOf((await get(w, { drift: "1" })).rides).length, 1);
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
  assert.deepEqual((await get(w, { stored: "" })).ids, ["p"]);
  assert.deepEqual((await get(w, { stored: "p" })).lines, lines);
  const hr = {
    ...noPowerResult("h", NOW - DAY, false, []),
    samples: [0, 1, 2, 3].map((second) => ({
      second,
      power: null,
      heartRate: 120 + second,
      cadence: null,
      speed: null,
    })),
  };
  await w.db.putRecord("u1", {
    seq: 2,
    id: "h",
    startedAt: hr.startedAt,
    durationSeconds: 4,
    load: null,
    source: "recorded",
    name: "h",
    summary: null,
    version: 1,
    deleted: false,
    pointer: "u1/h",
  });
  await w.results.putResult("u1", hr);
  const analysis = (await get(w, { ride: "h" })).analysis;
  const chart = isBody(analysis) ? analysis.chart : null;
  assert.ok(isBody(chart) && Array.isArray(chart.heartRate));
  assert.equal(chart.heartRate.length, 4);
  await w.results.removeResult("u1", "p");
  assert.equal(await w.results.hasResult("u1", "p"), false);
  assert.equal(
    rowsOf((await get(w, { bands: "1" })).rides).some((r) => r.id === "p"),
    false,
  );
  assert.equal(
    rowsOf((await get(w, { rideBests: "1" })).rides).some((r) => r.id === "p"),
    false,
  );
});

test("1418-S5 an uploaded Ride with power leaves a stored result with its bests and is not incomplete", async () => {
  const w = world();
  const up = await upload(w, "s5", 2);
  const [row] = await w.results.listResults("u1");
  assert.deepEqual(
    row?.bests,
    resultsOfLines(up.id, up.startedAt, up.lines).bests,
  );
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
});

const seedRides = async (w: World, count: number, lines: readonly string[]) => {
  for (let i = 0; i < count; i++) {
    const id = `m${String(i).padStart(3, "0")}`;
    await w.db.putRecord("u1", {
      seq: i + 1,
      id,
      startedAt: NOW - (i + 1) * DAY,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      summary: null,
      version: 1,
      deleted: false,
      pointer: `u1/${id}`,
    });
    await w.blobs.put(`u1/${id}`, gzipSync(JSON.stringify(lines)));
  }
};

test("1422-S1 the fill and the incomplete count never select samples or lines", async () => {
  const w = world();
  const lines = await hard("s");
  await seedRides(w, 3, lines);
  const seen: string[] = [];
  const spy: Sql = async (strings, ...values) => {
    seen.push(strings.join("?"));
    return w.sql(strings, ...values);
  };
  const results = neonRideResultsDb("postgres://none", spy);
  const deps = { auth, db: w.db, blobs: w.blobs, results };
  const run = (method: string, query: Record<string, string>) =>
    handleRideRecords(
      { method, authorization: "Bearer a", query, body: undefined, now: NOW },
      deps,
    );
  await run("POST", { fill: "1" });
  await run("GET", { incomplete: "1" });
  await run("POST", { fill: "1" });
  const selects = seen.filter((t) => /\bselect\b/i.test(t));
  assert.ok(selects.length > 0);
  for (const text of selects) {
    const list = text.replace(/\bfrom\b[\s\S]*$/i, "");
    const bare = list
      .replace(/lines\s+is\s+not\s+null/gi, "")
      .replace(/lines\s*=\s*'\[\]'::jsonb/gi, "");
    assert.doesNotMatch(bare, /\b(samples|lines)\b/, text);
  }
});

test("1422-S2 an account with 200 full Rides fills in batches and every answer stays under 2 MB", async () => {
  const w = world();
  const lines = await hard("big");
  await seedRides(w, 200, lines);
  let filled = 0;
  let calls = 0;
  do {
    const r = await call(w, "POST", { fill: "1", limit: "20" });
    filled = filledOf(r.body);
    calls += 1;
  } while (filled >= 20 && calls < 20);
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
  const queries: Record<string, string>[] = [
    { bands: "1" },
    { bests: "1" },
    { rideBests: "1" },
    { drift: "1" },
  ];
  for (const q of queries) {
    const r = await call(w, "GET", q);
    assert.equal(r.status, 200);
    assert.ok(JSON.stringify(r.body).length < 2_000_000, JSON.stringify(q));
  }
});

test("1422-S3 a Ride that cannot be worked out does not lose the others in its batch", async () => {
  const w = world();
  const lines = await hard("t");
  await seedRides(w, 5, lines);
  const get0 = w.blobs.get;
  w.blobs.get = async (p) => {
    if (p === "u1/m001") throw new Error("storage down");
    return get0(p);
  };
  await call(w, "POST", { fill: "1", limit: "20" });
  const stored = (await w.results.listResults("u1")).map((r) => r.id).sort();
  assert.deepEqual(stored, ["m000", "m002", "m003", "m004"]);
  w.blobs.get = get0;
  await call(w, "POST", { fill: "1", limit: "20" });
  assert.deepEqual(await get(w, { incomplete: "1" }), { incomplete: 0 });
});
