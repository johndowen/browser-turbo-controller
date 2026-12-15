import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryRideFileStore, Ride, simulatedTurbo } from "@turbo/core";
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
