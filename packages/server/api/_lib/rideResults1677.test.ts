import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { BEST_DURATIONS } from "@turbo/core";
import type { Auth } from "./auth.js";
import { neonRideResultsDb } from "./db.js";
import type { Sql } from "./neonRideFiles.js";
import { handleRideRecords } from "./rideRecords.js";
import { accountBests, type RideResult } from "./rideResults.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const NOW = 1_800_000_000_000;
const BANDS = { "200": 60, "250": 30 };

const stored = (id: string, ago: number, hasPower: boolean): RideResult => ({
  id,
  startedAt: NOW - ago,
  outdoor: false,
  hasPower,
  bests: BEST_DURATIONS.map(() => 300),
  samples: [],
  powerBands: BANDS,
  heartRateBands: { "140": 90 },
  drift: {
    ftp: 250,
    samples: [],
    efforts: [],
    durability: { ftp: 250, decoupling: 4, threshold: null },
  },
  lines: [],
});

const run = async (query: Record<string, string>) => {
  const pg = new PGlite();
  const answers: { text: string; rows: Record<string, unknown>[] }[] = [];
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    const rows = (await pg.query<Record<string, unknown>>(text, values)).rows;
    answers.push({ text, rows });
    return rows;
  };
  const results = neonRideResultsDb("postgres://none", sql);
  const rides = [stored("A", 3_600_000, true), stored("B", 7_200_000, false)];
  for (const r of rides) await results.putResult("u1", r);
  const res = await handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query,
      body: undefined,
      now: NOW,
    },
    {
      auth,
      db: {
        listRecords: async () => [],
        getRecord: async () => null,
        putRecord: async () => undefined,
      },
      blobs: {
        put: async () => undefined,
        get: async () => null,
        list: async () => [],
        remove: async () => undefined,
      },
      results,
      settings: {
        allSettings: async () => ({}),
        putSetting: async () => undefined,
      },
    },
  );
  const rows = answers
    .filter((a) => a.text.includes("select ride_id, started_at"))
    .flatMap((a) => a.rows);
  return { res, rows, rides };
};
const allNull = (rows: Record<string, unknown>[], cols: string[]) => {
  assert.ok(rows.length > 0);
  for (const r of rows) for (const c of cols) assert.equal(r[c], null, c);
};

test("1677-S1 the bests answer reads only the stored bests", async () => {
  const { res, rows, rides } = await run({ bests: "1" });
  assert.equal(res.status, 200);
  const expected = await accountBests(
    {
      listResults: async () => rides,
      hasResult: async () => true,
      putResult: async () => undefined,
      removeResult: async () => undefined,
    },
    "u1",
    {},
  );
  assert.deepEqual(res.body, expected);
  allNull(rows, ["power_bands", "heart_rate_bands"]);
});

test("1677-S2 the bands answer reads only the stored power bands", async () => {
  const { res, rows } = await run({ bands: "1" });
  assert.equal(res.status, 200);
  const rides = (
    typeof res.body === "object" && res.body !== null && "rides" in res.body
      ? [...(Array.isArray(res.body.rides) ? res.body.rides : [])]
      : []
  ).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(
    { rides },
    {
      rides: [
        {
          id: "A",
          startedAt: NOW - 3_600_000,
          hasPower: true,
          powerBands: BANDS,
        },
        {
          id: "B",
          startedAt: NOW - 7_200_000,
          hasPower: false,
          powerBands: BANDS,
        },
      ],
    },
  );
  allNull(rows, ["bests", "heart_rate_bands"]);
});

test("1677-S3 the durability answer reads only the stored durability", async () => {
  const { res, rows } = await run({ durability: "1" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    rides: [
      { id: "A", startedAt: NOW - 3_600_000, decoupling: 4, threshold: null },
      { id: "B", startedAt: NOW - 7_200_000, decoupling: 4, threshold: null },
    ],
  });
  allNull(rows, ["bests", "power_bands", "heart_rate_bands"]);
});
