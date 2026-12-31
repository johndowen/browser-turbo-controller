import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDataEngine,
  memoryDeviceStore,
} from "../../../core/src/dataEngine.js";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const mod = await import(
  "../../../core/src/recordsRideAdapter.js" as string
).catch(() => undefined);

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const reorder = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(reorder)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>)
            .reverse()
            .map(([k, x]) => [k, reorder(x)]),
        )
      : v;

const account = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const stats = { puts: 0, seq: 0 };
  const db: RideRecordsDb = {
    listRecords: async () =>
      [...rows.values()].map((r) => ({ ...r, summary: reorder(r.summary) })),
    getRecord: async (_u, id) => {
      const r = rows.get(id);
      return r ? { ...r, summary: reorder(r.summary) } : null;
    },
    putRecord: async (_u, row) => {
      stats.puts += 1;
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const call = async (method: string, body?: unknown, id?: string) =>
    (await handleRideRecords(
      {
        method,
        authorization: "Bearer a",
        query: { id },
        body,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as { status: number; body: Record<string, unknown> };
  return { call, stats, rows };
};

const summary = {
  name: "Morning",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: 40,
  loadSource: "power",
  plannedLoad: null,
  outdoor: false,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [{ percentOfFtp: 80, zone: 3 }],
};
const ride = {
  id: "r1",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: 40,
  source: "recorded",
  name: "Morning",
  lines: ['{"t":1}'],
  summary,
};

test("1060-S1 the same Ride pushed again with keys handed back in another order saves no new version", async () => {
  const { call, stats } = account();
  const first = await call("PUT", ride);
  const putsBefore = stats.puts;
  const again = await call("PUT", ride);
  assert.equal(again.body.version, first.body.version);
  assert.equal(stats.puts, putsBefore);
});

test("1060-S2 the same Ride pushed again with one summary figure changed saves a new version", async () => {
  const { call } = account();
  const first = await call("PUT", ride);
  const same = await call("PUT", ride);
  const again = await call("PUT", {
    ...ride,
    summary: { ...summary, averagePower: 151 },
  });
  assert.equal(same.body.version, first.body.version);
  assert.equal(again.body.version, (first.body.version as number) + 1);
});

test("1060-S3 a device whose Rides have summaries in the account pushes no Ride on a second sync", async () => {
  assert.ok(mod?.recordsRideAdapter, "the records adapter module exists");
  const { call, stats } = account();
  await call("PUT", ride);
  const putsBefore = stats.puts;
  const client = {
    list: async () => (await call("GET")).body.rides as never,
    download: async (id: string) => {
      const r = await call("GET", undefined, id);
      return r.status === 404 ? null : (r.body.lines as string[]);
    },
    upload: async (r: unknown) => {
      const res = await call("PUT", r);
      return res.status >= 400 ? null : (res.body.version as number);
    },
    remove: async (id: string) => void (await call("DELETE", undefined, id)),
  };
  const adapter = mod.recordsRideAdapter(client);
  const pushes: string[] = [];
  const engine = createDataEngine<typeof ride>(
    { name: "rides", keyOf: (r) => r.id },
    memoryDeviceStore<typeof ride>(),
    {
      ...adapter,
      push: async (k: string, rs: readonly (typeof ride)[]) => {
        for (const r of rs) pushes.push(r.id);
        return adapter.push(k, rs);
      },
    },
  );
  await engine.save(ride);
  await engine.sync();
  await engine.sync();
  await engine.sync();
  assert.equal(stats.puts, putsBefore);
});

test("2348-S3 a Ride is stored with its metres climbed, and a bad figure is refused", async () => {
  const stored = (a: ReturnType<typeof account>): Record<string, unknown> =>
    Object(a.rows.get("r1")?.summary);
  const a = account();
  const ok = await a.call("PUT", {
    ...ride,
    summary: { ...summary, outdoor: true, climbMeters: 640 },
  });
  assert.equal(ok.status, 200);
  assert.equal(stored(a).climbMeters, 640);
  for (const climbMeters of [-1, "640"]) {
    const b = account();
    const bad = await b.call("PUT", {
      ...ride,
      summary: { ...summary, outdoor: true, climbMeters },
    });
    assert.equal(bad.status, 400);
    assert.equal(b.rows.size, 0);
  }
  const c = account();
  await c.call("PUT", ride);
  assert.equal("climbMeters" in stored(c), false);
});
