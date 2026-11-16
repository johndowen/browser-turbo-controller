import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type AccountBlobs,
  type AccountDb,
  type AccountIdentities,
  handleDeleteAccount,
  ridePrefixFor,
} from "./account.js";
import type { Auth } from "./auth.js";
import {
  handleRides,
  type RideBlobs,
  type RideRow,
  type RidesDb,
} from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const world = () => {
  const rows = new Set(["u1", "u2"]);
  const files = new Set([
    `${ridePrefixFor("u1")}r1.json.gz`,
    `${ridePrefixFor("u2")}r2.json.gz`,
  ]);
  const accounts = new Set(["u1", "u2"]);
  const order: string[] = [];
  const db: AccountDb = {
    deleteRider: async (u) => {
      order.push("rows");
      rows.delete(u);
    },
  };
  const blobs: AccountBlobs = {
    removeAllFor: async (u) => {
      order.push("files");
      for (const f of files)
        if (f.startsWith(ridePrefixFor(u))) files.delete(f);
    },
  };
  const identities: AccountIdentities = {
    deleteUser: async (u) => {
      order.push("account");
      accounts.delete(u);
    },
  };
  return {
    rows,
    files,
    accounts,
    order,
    deps: { auth, db, blobs, identities },
  };
};
const del = (token?: string) => ({
  method: "DELETE",
  authorization: token ? `Bearer ${token}` : undefined,
});

test("a request without a valid token is refused and removes nothing", async () => {
  const w = world();
  assert.equal((await handleDeleteAccount(del(), w.deps)).status, 401);
  assert.equal((await handleDeleteAccount(del("bad"), w.deps)).status, 401);
  assert.equal(w.rows.size, 2);
  assert.equal(w.files.size, 2);
});

test("only DELETE is accepted", async () => {
  const w = world();
  const r = await handleDeleteAccount(
    { method: "GET", authorization: "Bearer a" },
    w.deps,
  );
  assert.equal(r.status, 405);
  assert.equal(w.rows.size, 2);
});

test("deleting removes the Rider's files, rows and account, and no other Rider's", async () => {
  const w = world();
  const r = await handleDeleteAccount(del("a"), w.deps);
  assert.equal(r.status, 200);
  assert.deepEqual(w.order, ["files", "rows", "account"]);
  assert.deepEqual([...w.rows], ["u2"]);
  assert.deepEqual([...w.accounts], ["u2"]);
  assert.deepEqual([...w.files], [`${ridePrefixFor("u2")}r2.json.gz`]);
});

test("a second request finds nothing: the sign-in no longer works", async () => {
  const w = world();
  await handleDeleteAccount(del("a"), w.deps);
  const gone: Auth = {
    verify: async (t) =>
      t === "a" && w.accounts.has("u1") ? { userId: "u1" } : null,
  };
  const again = await handleDeleteAccount(del("a"), { ...w.deps, auth: gone });
  assert.equal(again.status, 401);
});

test("a failure keeps the account so the Rider can try again, and leaks nothing", async () => {
  const w = world();
  const broken = {
    ...w.deps,
    db: {
      deleteRider: async () => {
        throw new Error("secret dsn");
      },
    },
  };
  const r = await handleDeleteAccount(del("a"), broken);
  assert.equal(r.status, 503);
  assert.ok(!JSON.stringify(r.body).includes("secret"));
  assert.ok(w.accounts.has("u1"));
});

test("a user id cannot reach another Rider's file prefix", () => {
  assert.notEqual(ridePrefixFor("u1"), ridePrefixFor("u1/../u2"));
  assert.ok(!ridePrefixFor("u1/x").startsWith(ridePrefixFor("u1")));
});

test("deleting the account removes every imported Ride from the server", async () => {
  const rows = new Map<string, RideRow>();
  const files = new Map<string, Uint8Array>();
  const ridesDb: RidesDb = {
    listRides: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRide: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    insertRide: async (u, row) => void rows.set(`${u}/${row.id}`, row),
    allPointers: async () => [...rows.values()].map((r) => r.pointer),
  };
  const rideBlobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async () => {},
  };
  const put = (token: string, id: string) =>
    handleRides(
      {
        method: "PUT",
        authorization: `Bearer ${token}`,
        query: {},
        now: 2_000_000_000_000,
        body: {
          id,
          startedAt: 1_700_000_000_000,
          durationSeconds: 60,
          load: 10,
          source: "imported",
          name: "x",
          lines: ['{"type":"outdoor-ride"}'],
        },
      },
      { auth, db: ridesDb, blobs: rideBlobs },
    );
  const imp = (n: string) => `imp_${n.repeat(24)}`;
  assert.equal((await put("a", imp("1"))).status, 200);
  assert.equal((await put("a", imp("2"))).status, 200);
  assert.equal((await put("b", imp("3"))).status, 200);
  const r = await handleDeleteAccount(del("a"), {
    auth,
    db: {
      deleteRider: async (u) => {
        for (const k of [...rows.keys()])
          if (k.startsWith(`${u}/`)) rows.delete(k);
      },
    },
    blobs: {
      removeAllFor: async (u) => {
        for (const f of [...files.keys()])
          if (f.startsWith(ridePrefixFor(u))) files.delete(f);
      },
    },
    identities: { deleteUser: async () => {} },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(await ridesDb.listRides("u1"), []);
  assert.ok(![...files.keys()].some((f) => f.startsWith(ridePrefixFor("u1"))));
  assert.equal((await ridesDb.listRides("u2")).length, 1);
  assert.equal(files.size, 1);
});
