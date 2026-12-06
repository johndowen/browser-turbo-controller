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
  const stats = { downloads: 0, fullLists: 0 };
  const call = async (
    method: string,
    body?: unknown,
    id?: string,
    since?: string,
  ) =>
    (await handleRideRecords(
      {
        method,
        authorization: "Bearer a",
        query: { id, since },
        body,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as { status: number; body: Record<string, unknown> };
  const client = {
    async list() {
      stats.fullLists += 1;
      return (await call("GET")).body.rides as never;
    },
    async changes(since: number | null) {
      if (since === null) stats.fullLists += 1;
      const r = await call(
        "GET",
        undefined,
        undefined,
        since === null ? undefined : String(since),
      );
      return {
        rides: (r.body.rides ?? []) as never[],
        deleted: (r.body.deleted ?? []) as string[],
        cursor: r.body.cursor as number,
        full: since === null,
      };
    },
    async download(id: string) {
      stats.downloads += 1;
      const r = await call("GET", undefined, id);
      return r.status === 404 ? null : (r.body.lines as string[]);
    },
    async upload(r: Ride) {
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
  return createDataEngine<Ride>(
    { name: "rides", keyOf: (r) => r.id },
    memoryDeviceStore<Ride>(),
    mod.recordsRideAdapter(client),
  );
};

const ride = (id: string): Ride => ({
  id,
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: null,
  source: "recorded",
  name: id,
  lines: ['{"t":1}'],
});

test("982-S1 a second sync with nothing changed downloads no Ride and no full list", async () => {
  const { client, stats } = account();
  const a = device(client);
  const b = device(client);
  await a.save(ride("r1"));
  await a.sync();
  await b.sync();
  const before = { ...stats };
  await b.sync();
  assert.equal(stats.downloads, before.downloads);
  assert.equal(stats.fullLists, before.fullLists);
  assert.deepEqual(
    (await b.list()).map((r) => r.id),
    ["r1"],
  );
});

test("982-S2 a Ride finished on another device is the only Ride received", async () => {
  const { client, stats } = account();
  const a = device(client);
  const b = device(client);
  await a.save(ride("r1"));
  await a.sync();
  await b.sync();
  await a.save(ride("r2"));
  await a.sync();
  const before = { ...stats };
  await b.sync();
  assert.equal(stats.downloads - before.downloads, 1);
  assert.equal(stats.fullLists, before.fullLists);
  assert.deepEqual((await b.list()).map((r) => r.id).sort(), ["r1", "r2"]);
});

test("982-S3 a Ride deleted on another device is learned from the changes and removed without a full list", async () => {
  const { client, stats } = account();
  const a = device(client);
  const b = device(client);
  await a.save(ride("r1"));
  await a.save(ride("r2"));
  await a.sync();
  await b.sync();
  await a.delete("r1");
  await a.sync();
  const before = { ...stats };
  await b.sync();
  assert.equal(stats.fullLists, before.fullLists);
  assert.equal(stats.downloads, before.downloads);
  assert.deepEqual(
    (await b.list()).map((r) => r.id),
    ["r2"],
  );
  await b.sync();
  assert.deepEqual(
    (await b.list()).map((r) => r.id),
    ["r2"],
  );
});

test("982-S4 a device without a sync position receives the full set once and keeps a position", async () => {
  const { client, stats } = account();
  const a = device(client);
  const b = device(client);
  await a.save(ride("r1"));
  await a.save(ride("r2"));
  await a.sync();
  await b.sync();
  assert.equal(stats.downloads, 2);
  assert.deepEqual((await b.list()).map((r) => r.id).sort(), ["r1", "r2"]);
  const lists = stats.fullLists;
  await b.sync();
  assert.equal(stats.fullLists, lists);
});
