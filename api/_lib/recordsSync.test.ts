import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDataEngine,
  memoryDeviceStore,
} from "../../packages/core/src/dataEngine.js";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const mod = await import(
  "../../packages/core/src/recordsRideAdapter.js" as string
).catch(() => undefined);

type Ride = {
  id: string;
  startedAt: number;
  durationSeconds: number;
  load: number | null;
  source: string;
  name: string;
  lines: readonly string[];
};
const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};

const account = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const db: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, row) => void rows.set(row.id, row),
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const stats = { downloads: 0, uploads: 0 };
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
  const client = {
    async list() {
      return (await call("GET")).body.rides as never;
    },
    async download(id: string) {
      stats.downloads += 1;
      const r = await call("GET", undefined, id);
      return r.status === 404 ? null : (r.body.lines as string[]);
    },
    async upload(r: Ride) {
      stats.uploads += 1;
      const res = await call("PUT", r);
      return res.status >= 400 ? null : (res.body.version as number);
    },
    async remove(id: string) {
      await call("DELETE", undefined, id);
    },
  };
  return { client, stats };
};

const device = (client: unknown) => {
  assert.ok(mod?.recordsRideAdapter, "the records adapter module exists");
  const adapter = mod.recordsRideAdapter(client);
  const pushes: string[] = [];
  const spy = {
    ...adapter,
    push: async (k: string, rs: readonly Ride[]) => {
      for (const r of rs) pushes.push(r.id);
      return adapter.push(k, rs);
    },
  };
  return {
    engine: createDataEngine<Ride>(
      { name: "rides", keyOf: (r) => r.id },
      memoryDeviceStore<Ride>(),
      spy,
    ),
    pushes,
  };
};

const ride: Ride = {
  id: "r1",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: null,
  source: "recorded",
  name: "Morning",
  lines: ['{"t":1}', '{"t":2}'],
};

test("962-S1 device B lists a Ride device A synced, with its Ride File", async () => {
  const { client } = account();
  const a = device(client);
  const b = device(client);
  await a.engine.save(ride);
  await a.engine.sync();
  await b.engine.sync();
  assert.deepEqual(await b.engine.list(), [{ ...ride, summary: null }]);
});

test("962-S2 a Ride held at an unchanged version is not downloaded again", async () => {
  const { client, stats } = account();
  const a = device(client);
  const b = device(client);
  await a.engine.save(ride);
  await a.engine.sync();
  await b.engine.sync();
  assert.equal(stats.downloads, 1);
  await b.engine.sync();
  assert.equal(stats.downloads, 1);
  assert.deepEqual(await b.engine.list(), [{ ...ride, summary: null }]);
});

test("962-S3 a Ride deleted on A and synced is gone from B and not pushed", async () => {
  const { client } = account();
  const a = device(client);
  const b = device(client);
  await a.engine.save(ride);
  await a.engine.sync();
  await b.engine.sync();
  await a.engine.delete("r1");
  await a.engine.sync();
  b.pushes.length = 0;
  await b.engine.sync();
  assert.deepEqual(await b.engine.list(), []);
  assert.deepEqual(b.pushes, []);
});
