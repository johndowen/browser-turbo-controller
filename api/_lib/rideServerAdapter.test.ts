import assert from "node:assert/strict";
import { test } from "node:test";
import type { RideServer } from "../../packages/core/src/rideSync.js";
import type { Auth } from "./auth.js";
import {
  handleRides,
  type RideBlobs,
  type RideRow,
  type RidesDb,
} from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const mod = await import(
  "../../packages/core/src/rideServerAdapter.js" as string
).catch(() => undefined);
const core = await import("../../packages/core/src/dataEngine.js");

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};

const world = () => {
  const rows = new Map<string, RideRow>();
  const tombstones = new Set<string>();
  const files = new Map<string, Uint8Array>();
  const db: RidesDb = {
    listRides: async () => [...rows.values()],
    getRide: async (_u, id) => rows.get(id) ?? null,
    insertRide: async (_u, row) => void rows.set(row.id, row),
    allPointers: async () => [...rows.values()].map((r) => r.pointer),
    deleteRide: async (_u, id) => void rows.delete(id),
    markDeleted: async (_u, id) => void tombstones.add(id),
    listDeleted: async () => [...tombstones],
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
    (await handleRides(
      {
        method,
        authorization: "Bearer a",
        query: { id },
        body,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as { status: number; body: Record<string, unknown> };
  const server: RideServer = {
    async upload(ride) {
      const r = await call("PUT", ride);
      return r.status >= 400 ? "rejected" : "accepted";
    },
    async list() {
      return (await call("GET")).body.rides as never;
    },
    async download(id) {
      const r = await call("GET", undefined, id);
      return r.status === 404 ? null : (r.body.lines as string[]);
    },
    async remove(id) {
      await call("DELETE", undefined, id);
    },
    async deleted() {
      return (await call("GET")).body.deleted as string[];
    },
  };
  return { server, files };
};

const ride = {
  id: "r1",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: null,
  source: "recorded",
  name: "Morning",
  lines: ['{"t":1}', '{"t":2}'],
};
const adapterOver = (server: RideServer) => {
  assert.ok(mod?.rideServerAdapter, "adapter missing");
  return mod.rideServerAdapter(
    server,
  ) as import("../../packages/core/src/dataEngine.js").ServerAdapter<
    typeof ride
  >;
};

test("946-S1 a pushed finished Ride is pulled back with its Ride File", async () => {
  const { server } = world();
  const adapter = adapterOver(server);
  await adapter.push("rides", [ride]);
  assert.deepEqual(await adapter.pull("rides"), [ride]);
});

test("946-S2 a deleted Ride is no longer pulled and its Ride File is removed", async () => {
  const { server, files } = world();
  const adapter = adapterOver(server);
  await adapter.push("rides", [ride]);
  assert.equal(files.size, 1);
  await adapter.delete?.("rides", "r1");
  assert.deepEqual(await adapter.pull("rides"), []);
  assert.equal(files.size, 0);
});

test("946-S3 deleting a Ride the server does not have reports not found", async () => {
  const { server } = world();
  const adapter = adapterOver(server);
  await assert.rejects(
    async () => adapter.delete?.("rides", "nope"),
    core.ServerNotFoundError,
  );
});
