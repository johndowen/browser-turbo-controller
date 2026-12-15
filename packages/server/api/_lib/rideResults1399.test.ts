import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BEST_DURATIONS,
  bestsOfLines,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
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
const DAY = 86_400_000;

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

const indoor = (text: string, ftp: number, seconds: number) => {
  let now = 1_700_000_000_000;
  const store = memoryRideFileStore();
  const file = store.file("x");
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Test",
    text,
    ftp,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < seconds; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return file.lines();
};
const outdoorLines = (identity: string, startedAt: number, watts: number) => [
  JSON.stringify({
    type: "outdoor-ride",
    ts: startedAt,
    ride: {
      identity,
      startedAt,
      samples: Array.from({ length: 400 }, (_, i) => ({
        ts: startedAt + i * 1000,
        power: watts,
        heartRate: 120 + (i % 7),
        cadence: 80,
        speed: 8,
        distance: i * 8,
      })),
      summary: {
        durationSeconds: 400,
        elapsedSeconds: 400,
        averagePower: watts,
        averageHeartRate: 123,
        averageCadence: 80,
        maxPower: watts,
        maxHeartRate: 126,
        averageSpeed: 8,
        distanceMeters: 3200,
      },
      load: { load: 10, method: "power", ftp: 200, thresholdHeartRate: null },
    },
  }),
];
const body = (id: string, startedAt: number, lines: readonly string[]) => ({
  id,
  startedAt,
  durationSeconds: 600,
  load: 10,
  source: "recorded",
  name: id,
  lines,
});

type Answer = {
  bests: {
    seconds: number;
    best: {
      watts: number;
      rideId: string;
      startedAt: number;
      outdoor: boolean;
    } | null;
  }[];
  uncounted: number;
};
const bestsOf = async (w: World, token: string, q: Record<string, string>) => {
  const r = await call(w, "GET", token, { bests: "1", ...q });
  assert.equal(r.status, 200);
  const parsed: Answer = JSON.parse(JSON.stringify(r.body));
  return parsed;
};

test("1399-S1 uploading a Ride stores its results and the account answers best powers per Rider", async () => {
  const w = world();
  const steady = indoor("Steady\n-30m 100%", 200, 1800);
  const sprint = indoor("Sprint\n-2m 100%", 700, 120);
  const outdoor = outdoorLines("o1", NOW - 3 * DAY, 310);
  const rides = [
    ["steady", NOW - 5 * DAY, steady],
    ["sprint", NOW - 4 * DAY, sprint],
    ["outdoor", NOW - 3 * DAY, outdoor],
  ] as const;
  for (const [id, at, lines] of rides)
    assert.equal(
      (await call(w, "PUT", "a", {}, body(id, at, lines))).status,
      200,
    );
  await call(
    w,
    "PUT",
    "b",
    {},
    body("bride", NOW - 2 * DAY, indoor("Big\n-2m 100%", 1500, 120)),
  );

  const stored = await w.resultsDb.listResults("u1");
  assert.equal(stored.length, 3);
  for (const [id, at, lines] of rides) {
    const row = stored.find((r) => r.id === id);
    assert.ok(row, `${id} has stored results`);
    assert.deepEqual(
      row.bests,
      bestsOfLines({ id, startedAt: at, outdoor: false }, lines)?.bests,
    );
    assert.ok(row.samples.length > 0);
    assert.ok(Object.keys(row.powerBands).length > 0);
    for (const key of Object.keys(row.powerBands))
      assert.equal(Number(key) % 5, 0);
  }
  const out = stored.find((r) => r.id === "outdoor");
  assert.equal(out?.outdoor, true);
  assert.ok(out?.samples.every((s) => s.distance !== undefined));
  assert.ok(Object.keys(out?.heartRateBands ?? {}).length > 0);

  const all = await bestsOf(w, "a", {});
  assert.equal(all.bests.length, BEST_DURATIONS.length);
  const winner = (a: Answer, k: number) => a.bests[k]?.best;
  for (const [k] of BEST_DURATIONS.entries()) {
    const expected = rides
      .map(([id, at, lines]) => ({
        id,
        at,
        watts: bestsOfLines({ id, startedAt: at, outdoor: false }, lines)
          ?.bests[k],
      }))
      .filter((r) => typeof r.watts === "number")
      .sort((x, y) => (y.watts ?? 0) - (x.watts ?? 0))[0];
    assert.equal(winner(all, k)?.rideId, expected?.id);
    assert.equal(winner(all, k)?.watts, expected?.watts);
    assert.equal(winner(all, k)?.startedAt, expected?.at);
    assert.notEqual(winner(all, k)?.rideId, "bride");
  }
  assert.equal(winner(all, 0)?.outdoor, winner(all, 0)?.rideId === "outdoor");

  const ranged = await bestsOf(w, "a", {
    from: String(NOW - 5 * DAY),
    to: String(NOW - 4 * DAY),
  });
  for (const b of ranged.bests)
    assert.ok(b.best === null || ["steady", "sprint"].includes(b.best.rideId));

  await call(w, "DELETE", "a", { id: "sprint" });
  const after = await bestsOf(w, "a", {});
  for (const b of after.bests) assert.notEqual(b.best?.rideId, "sprint");
});

test("1399-S1 a throwing computation still uploads and counts as no power data", async () => {
  const w = world();
  const r = await call(
    w,
    "PUT",
    "a",
    {},
    body("bad", NOW - DAY, ["not json at all"]),
  );
  assert.equal(r.status, 200);
  assert.equal((await bestsOf(w, "a", {})).uncounted, 1);
});

test("1399-S2 the fill gives the same results as upload, is repeatable and resumable", async () => {
  const lines = {
    indoor: indoor("Steady\n-5m 100%", 250, 300),
    outdoor: outdoorLines("o2", NOW - 2 * DAY, 280),
    nopower: ["not json at all"],
  };
  const seed = async (w: World, results: boolean) => {
    const put = (id: string, at: number, l: readonly string[]) =>
      call(w, "PUT", "a", {}, body(id, at, l), results);
    await put("in", NOW - 3 * DAY, lines.indoor);
    await put("out", NOW - 2 * DAY, lines.outdoor);
    await put("none", NOW - DAY, lines.nopower);
    await put("gone", NOW - 4 * DAY, lines.indoor);
    await put("lost", NOW - 5 * DAY, lines.indoor);
    await call(w, "DELETE", "a", { id: "gone" }, undefined, results);
    w.files.delete(w.rows.get("u1/lost")?.pointer ?? "");
  };
  const reference = world();
  await seed(reference, true);
  const expected = (await reference.resultsDb.listResults("u1")).filter(
    (r) => r.id === "in" || r.id === "out",
  );
  assert.equal(expected.length, 2);

  const full = world();
  await seed(full, false);
  const copies = new Map(full.files);
  assert.equal((await call(full, "POST", "a", { fill: "1" })).status, 200);
  const first = await full.resultsDb.listResults("u1");
  await call(full, "POST", "a", { fill: "1" });
  assert.deepEqual(await full.resultsDb.listResults("u1"), first);
  assert.deepEqual(
    first.filter((r) => r.id === "in" || r.id === "out"),
    expected,
  );
  assert.equal(first.find((r) => r.id === "lost")?.hasPower, false);
  assert.equal(first.find((r) => r.id === "none")?.hasPower, false);
  assert.equal(
    first.some((r) => r.id === "gone"),
    false,
  );
  assert.deepEqual(full.files, copies);

  const partial = world();
  await seed(partial, false);
  await call(partial, "POST", "a", { fill: "1", limit: "1" });
  assert.equal((await partial.resultsDb.listResults("u1")).length, 1);
  await call(partial, "POST", "a", { fill: "1" });
  assert.deepEqual(await partial.resultsDb.listResults("u1"), first);
});

test("1399-S5 a Rider never sees another Rider's Ride", async () => {
  const w = world();
  await call(w, "PUT", "a", {}, body("mine", NOW - DAY, ["x"]));
  const list = await call(w, "GET", "b", {});
  assert.deepEqual(JSON.parse(JSON.stringify(list.body)).rides, []);
  assert.equal((await call(w, "GET", "b", { id: "mine" })).status, 404);
});

test("1407-S4 an uploaded Ride is stored and counted right away, so a following fill has nothing to do", async () => {
  const w = world();
  const put = await call(
    w,
    "PUT",
    "a",
    {},
    body("up", NOW - DAY, indoor("Steady\n-5m 100%", 250, 300)),
  );
  assert.equal(put.status, 200);
  assert.equal(await w.resultsDb.hasResult("u1", "up"), true);
  const answer = await bestsOf(w, "a", {});
  assert.ok(answer.bests.some((b) => b.best?.rideId === "up"));
  const fill = await call(w, "POST", "a", { fill: "1" });
  assert.equal(fill.status, 200);
  assert.equal(JSON.parse(JSON.stringify(fill.body)).filled, 0);
});
