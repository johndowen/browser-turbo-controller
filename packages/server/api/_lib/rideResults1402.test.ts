import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bandLimits,
  findEfforts,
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
import type { RideResult, RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_800_000_000_000;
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
  return { db, blobs, resultsDb };
};
type World = ReturnType<typeof world>;

const call = (
  w: World,
  method: string,
  query: Record<string, string>,
  body?: unknown,
  withResults = true,
) =>
  handleRideRecords(
    { method, authorization: "Bearer a", query, body, now: NOW },
    {
      auth,
      db: w.db,
      blobs: w.blobs,
      ...(withResults ? { results: w.resultsDb } : {}),
    },
  );

const hard = async (id: string, ftp: number) => {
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

const put = async (
  w: World,
  id: string,
  age: number,
  ftp: number,
  withResults: boolean,
) => {
  const lines = await hard(id, ftp);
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
      lines,
    },
    withResults,
  );
  assert.equal(r.status, 200);
  return { id, startedAt: NOW - age * DAY, lines };
};

test("1402-S1 the drift answer gives the stored drift data of every live Ride, in one request, so the limits match the Ride Files", async () => {
  const w = world();
  const a = await put(w, "a", 3, 250, true);
  const e = await put(w, "e", 5, 250, false);
  const f = await put(w, "f", 8, 250, true);
  const c = await put(w, "c", 50, 250, true);
  await fill(w);
  await fill(w);
  const answer = await call(w, "GET", { drift: "1" });
  assert.equal(answer.status, 200);
  const parsed: {
    rides?: {
      id: string;
      startedAt: number;
      outdoor: boolean;
      drift: {
        ftp: number | null;
        samples: {
          ts: number;
          power: number | null;
          heartRate: number | null;
        }[];
      };
    }[];
  } = JSON.parse(JSON.stringify(answer.body));
  assert.deepEqual(parsed.rides?.map((r) => r.id).sort(), ["a", "c", "e", "f"]);
  assert.ok((parsed.rides ?? []).every((r) => r.drift?.samples?.length > 0));
  const today = new Date(NOW);
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const got = bandLimits(
    (parsed.rides ?? []).map((r) => ({
      startedAt: r.startedAt,
      efforts: findEfforts(r.drift.samples, r.drift.ftp ?? 200),
    })),
    key,
  );
  const expected = bandLimits(
    [a, e, f, c].map((r) => ({
      startedAt: r.startedAt,
      efforts: rideEfforts(r.id, r.lines, 200),
    })),
    key,
  );
  assert.deepEqual(got, expected);
  assert.notEqual(got[0]?.seconds, null);
});

const fill = (w: World) => call(w, "POST", { fill: "1" });

test("1402-S1 the Neon-backed store returns the stored drift data", async () => {
  const drift = {
    ftp: 250,
    samples: [{ ts: 1, power: 200, heartRate: 140 }],
  };
  const sql: Sql = async (strings) =>
    strings.join("?").includes("select ride_id")
      ? [
          {
            ride_id: "a",
            started_at: 5,
            outdoor: false,
            has_power: true,
            bests: {},
            drift,
          },
        ]
      : [];
  const rows = await neonRideResultsDb("postgres://stub", sql).listResults(
    "u1",
  );
  assert.deepEqual(rows[0]?.drift, drift);
});
