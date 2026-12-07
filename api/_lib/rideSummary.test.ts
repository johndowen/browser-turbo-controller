import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { RideBlobs } from "./rides.js";

const mod = await import("./rideRecords.js").catch(() => undefined);
type Row = import("./rideRecords.js").RideRecord;

const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const NOW = 1_000_000_000_000;
const fakes = () => {
  const rows = new Map<string, Row>();
  const files = new Map<string, Uint8Array>();
  const db = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u: string, id: string) => rows.get(id) ?? null,
    putRecord: async (_u: string, row: Row) => {
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async () => {},
  };
  return { db, blobs, rows };
};
const call = (f: ReturnType<typeof fakes>, method: string, body?: unknown) => {
  assert.ok(mod, "the ride records module exists");
  return mod.handleRideRecords(
    { method, authorization: "Bearer a", query: {}, body, now: NOW },
    { auth, db: f.db, blobs: f.blobs },
  );
};
const summary = (powerGraph: unknown = [{ percentOfFtp: 80, zone: 2 }]) => ({
  name: "Sweet",
  startedAt: NOW - 10_000,
  durationSeconds: 600,
  load: 42,
  loadSource: "power",
  plannedLoad: 40,
  outdoor: false,
  averagePower: 150,
  averageHeartRate: 130,
  distanceMeters: 5000,
  powerGraph,
});
const ride = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  startedAt: NOW - 10_000,
  durationSeconds: 600,
  load: 42,
  source: "power",
  name: "Sweet",
  lines: ['{"ts":1}'],
  ...over,
});

test("1034-S1 listed Rides carry the pushed summary and no lines", async () => {
  const f = fakes();
  const s = summary(
    Array.from({ length: 48 }, () => ({ percentOfFtp: 90, zone: 3 })),
  );
  await call(f, "PUT", ride({ summary: s }));
  await call(f, "PUT", ride({ id: "old" }));
  const rides = (
    (await call(f, "GET")).body as {
      rides: { id: string; summary?: unknown; lines?: unknown }[];
    }
  ).rides;
  assert.deepEqual(rides.find((r) => r.id === "r1")?.summary, s);
  assert.equal(rides.find((r) => r.id === "old")?.summary, null);
  assert.ok(rides.every((r) => r.lines === undefined));
});

test("1034-S3 a summary whose power chart is not up to 48 slices of percent and Zone is refused with 400", async () => {
  for (const bad of [
    Array.from({ length: 49 }, () => ({ percentOfFtp: 90, zone: 3 })),
    "chart",
    [{ percentOfFtp: "90", zone: 3 }],
    [{ percentOfFtp: 90 }],
  ]) {
    const f = fakes();
    const r = await call(f, "PUT", ride({ summary: summary(bad) }));
    assert.equal(r.status, 400);
    assert.equal(f.rows.size, 0);
  }
});
