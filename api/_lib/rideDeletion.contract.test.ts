import assert from "node:assert/strict";
import { test } from "node:test";
import { rideDeletionContract } from "../../packages/core/src/rideDeletionContract.js";
import type { RideServer } from "../../packages/core/src/rideSync.js";
import type { Auth } from "./auth.js";
import {
  handleRides,
  type RideBlobs,
  type RideRow,
  type RidesDb,
} from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const NOW = CONTRACT_NOW;
const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};

const world = () => {
  const rows = new Map<string, RideRow>();
  const tombstones = new Set<string>();
  const files = new Map<string, Uint8Array>();
  const db: RidesDb = {
    listRides: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRide: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    insertRide: async (u, row) => void rows.set(`${u}/${row.id}`, row),
    allPointers: async () => [...rows.values()].map((r) => r.pointer),
    deleteRide: async (u, id) => void rows.delete(`${u}/${id}`),
    markDeleted: async (u, id) => void tombstones.add(`${u}/${id}`),
    listDeleted: async (u) =>
      [...tombstones]
        .filter((k) => k.startsWith(`${u}/`))
        .map((k) => k.slice(u.length + 1)),
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const serverFor = (token: string): RideServer => {
    const call = async (
      method: string,
      body?: unknown,
      id?: string,
    ): Promise<{ status: number; body: Record<string, unknown> }> =>
      (await handleRides(
        {
          method,
          authorization: `Bearer ${token}`,
          query: { id },
          body,
          now: NOW,
        },
        { auth, db, blobs },
      )) as { status: number; body: Record<string, unknown> };
    const ok = (r: { status: number }) => {
      if (r.status >= 400) throw new Error(`status ${r.status}`);
    };
    return {
      async upload(ride) {
        const r = await call("PUT", ride);
        if (r.status === 400 || r.status === 422) return "rejected";
        ok(r);
        return "accepted";
      },
      async list() {
        const r = await call("GET");
        ok(r);
        return r.body.rides as never;
      },
      async download(id) {
        const r = await call("GET", undefined, id);
        if (r.status === 404) return null;
        ok(r);
        return r.body.lines as string[];
      },
      async remove(id) {
        ok(await call("DELETE", undefined, id));
      },
      async deleted() {
        const r = await call("GET");
        ok(r);
        return r.body.deleted as string[];
      },
    };
  };
  return {
    server: serverFor("a"),
    signedOutServer: serverFor("expired"),
    empty: async () => rows.size === 0 && files.size === 0,
  };
};

for (const [name, scenario] of Object.entries(rideDeletionContract))
  test(`the Ride Deletion Contract on the real server API: ${name}`, async () => {
    await scenario(world());
    assert.ok(true);
  });
