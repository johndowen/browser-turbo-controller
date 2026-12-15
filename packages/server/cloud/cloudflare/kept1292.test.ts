import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "../../api/_lib/auth.js";
import {
  handlePlanRecords,
  type PlanRecordRow,
} from "../../api/_lib/planRecords.js";
import {
  handleRideRecords,
  type RideRecord,
} from "../../api/_lib/rideRecords.js";
import type { RideResult } from "../../api/_lib/rideResults.js";
import {
  handleWorkoutRecords,
  type WorkoutRecordRow,
} from "../../api/_lib/workoutRecords.js";
import { neonMessageStore } from "./handshakeStore.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const NOW = 2_000_000_000_000;

test("1292-S7 a message with a 60-second time to live reads 59 seconds later and not 61", async () => {
  const table = new Map<string, { value: string; expires: number }>();
  globalThis.fetch = async (_i, init) => {
    const parsed: unknown = JSON.parse(String(init?.body));
    const query = String(Reflect.get(Object(parsed), "query"));
    const rawParams: unknown = Reflect.get(Object(parsed), "params");
    const params = Array.isArray(rawParams) ? rawParams : [];
    const ok = (rows: unknown[][]) =>
      Response.json({
        rows,
        fields: [{ name: "value", dataTypeID: 25 }],
        command: "SELECT",
        rowCount: rows.length,
      });
    if (/from handshake_messages where key/.test(query)) {
      const r = table.get(String(params[0]));
      return r && r.expires > Number(params[1]) ? ok([[r.value]]) : ok([]);
    }
    if (/insert into handshake_messages/.test(query))
      table.set(String(params[0]), {
        value: String(params[1]),
        expires: Number(params[2]),
      });
    return ok([]);
  };
  let clock = 1_000_000;
  const store = neonMessageStore("postgres://x@localhost:1/db", () => clock);
  await store.put("K", "v", 60);
  clock += 59_000;
  assert.equal(await store.get("K"), "v");
  clock += 2_000;
  assert.equal(await store.get("K"), null);
});

test("1292-S8 a Workout and a planned Workout deleted on device 1 are gone for device 2 and stay gone", async () => {
  const w = new Map<string, WorkoutRecordRow>();
  const p = new Map<string, PlanRecordRow>();
  const gone = new Map<string, number>();
  const wdb = {
    list: async () => [...w.values()],
    put: async (_u: string, r: WorkoutRecordRow) => {
      if ((gone.get(`w${r.id}`) ?? -1) < r.at) w.set(r.id, r);
    },
    remove: async (_u: string, id: string) => {
      w.delete(id);
      gone.set(`w${id}`, NOW);
    },
  };
  const pdb = {
    list: async () => [...p.values()],
    put: async (_u: string, r: PlanRecordRow) => {
      if ((gone.get(`p${r.date}`) ?? -1) < r.at) p.set(r.date, r);
    },
    remove: async (_u: string, d: string) => {
      p.delete(d);
      gone.set(`p${d}`, NOW);
    },
  };
  const req = (method: string, body?: unknown, id?: string) => ({
    method,
    authorization: "Bearer a",
    query: { id },
    body,
    now: NOW,
  });
  await handleWorkoutRecords(
    req("PUT", { id: "w1", name: "n", text: "t", at: 1000 }),
    { auth, db: wdb },
  );
  await handlePlanRecords(
    req("PUT", {
      date: "2026-01-01",
      name: "n",
      text: "t",
      load: null,
      at: 1000,
    }),
    { auth, db: pdb },
  );
  await handleWorkoutRecords(req("DELETE", undefined, "w1"), { auth, db: wdb });
  await handlePlanRecords(req("DELETE", undefined, "2026-01-01"), {
    auth,
    db: pdb,
  });
  await handleWorkoutRecords(
    req("PUT", { id: "w1", name: "n", text: "t", at: 500 }),
    { auth, db: wdb },
  );
  await handlePlanRecords(
    req("PUT", {
      date: "2026-01-01",
      name: "n",
      text: "t",
      load: null,
      at: 500,
    }),
    { auth, db: pdb },
  );
  const gw = await handleWorkoutRecords(req("GET"), { auth, db: wdb });
  const gp = await handlePlanRecords(req("GET"), { auth, db: pdb });
  assert.deepEqual(gw.body, { workouts: [] });
  assert.deepEqual(gp.body, { plans: [] });
});

test("1417-S1 1292-S12 an uploaded Ride reads back unchanged through the stored-Ride read after more than a day", async () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const results = new Map<string, RideResult>();
  const deps = {
    auth,
    results: {
      listResults: async (u: string) =>
        [...results].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
      hasResult: async (u: string, id: string) => results.has(`${u}/${id}`),
      putResult: async (u: string, r: RideResult) => {
        results.set(`${u}/${r.id}`, r);
      },
      removeResult: async (u: string, id: string) => {
        results.delete(`${u}/${id}`);
      },
    },
    db: {
      listRecords: async () => [...rows.values()],
      getRecord: async (_u: string, id: string) => rows.get(id) ?? null,
      putRecord: async (_u: string, r: RideRecord) => void rows.set(r.id, r),
    },
    blobs: {
      put: async (k: string, d: Uint8Array) => void files.set(k, d),
      get: async (k: string) => files.get(k) ?? null,
      list: async () => [],
      remove: async (ks: string[]) => {
        for (const k of ks) files.delete(k);
      },
    },
  };
  const lines = ['{"ts":1}', '{"ts":2}'];
  const put = await handleRideRecords(
    {
      method: "PUT",
      authorization: "Bearer a",
      query: {},
      body: {
        id: "r1",
        startedAt: NOW - 1000,
        durationSeconds: 2,
        load: null,
        source: "app",
        name: "R",
        lines,
      },
      now: NOW,
    },
    deps,
  );
  assert.equal(put.status, 200);
  const got = await handleRideRecords(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { stored: "r1" },
      body: undefined,
      now: NOW + 3 * 86_400_000,
    },
    deps,
  );
  assert.equal(got.status, 200);
  assert.deepEqual(got.body, { lines });
});

test("1417-S2 1292-S10 the purge routes answer 404 Not found", async () => {
  const worker = (await import("./worker.js")).default;
  const env = {
    DATABASE_URL: "postgres://reader@localhost:1/btc",
    ASSETS: { fetch: async () => new Response("index-html") },
  };
  for (const path of ["/api/purge-workouts", "/api/purge-ride-files"]) {
    const res = await worker.fetch(
      new Request(`https://btc.example${path}`),
      env,
    );
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: "Not found." });
  }
});
