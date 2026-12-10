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

test("deleting removes every imported Ride file of the Rider, none remains", async () => {
  const w = world();
  w.files.add(`${ridePrefixFor("u1")}imp_abc123.json.gz`);
  w.files.add(`${ridePrefixFor("u1")}imp_def456.json.gz`);
  const r = await handleDeleteAccount(del("a"), w.deps);
  assert.equal(r.status, 200);
  assert.deepEqual(
    [...w.files].filter((f) => f.startsWith(ridePrefixFor("u1"))),
    [],
  );
  assert.ok(w.files.has(`${ridePrefixFor("u2")}r2.json.gz`));
});
