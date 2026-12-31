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

const dbMod = await import("./db.js").catch(() => undefined);

test("2315-S1 every table with a user_id is named in RIDER_TABLES", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = join(import.meta.dirname, "../..");
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n === "dist") continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (
        n.endsWith(".ts") &&
        !n.endsWith(".test.ts") &&
        !n.endsWith(".d.ts")
      )
        files.push(p);
    }
  };
  walk(root);
  const found = new Set<string>();
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(/create table if not exists (\w+) \(/g)) {
      let depth = 1;
      let i = (m.index ?? 0) + m[0].length;
      const start = i;
      for (; i < text.length && depth > 0; i++) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")") depth--;
      }
      if (text.slice(start, i).includes("user_id")) found.add(m[1] ?? "");
    }
  }
  assert.deepEqual(
    [...found].sort(),
    [
      "riders",
      "rider_settings",
      "rider_setting_records",
      "rider_ride_records",
      "rider_workout_records",
      "rider_plan_records",
      "rider_daily_fitness",
      "rider_daily_fitness_mark",
      "rider_ride_results",
      "rider_ai_tools",
      "rider_ai_daily",
    ].sort(),
  );
  for (const n of found)
    assert.ok(
      dbMod?.RIDER_TABLES.some((x) => x === n),
      n,
    );
});

test("2315-S2 deleteRider empties the present tables in one transaction", async () => {
  const queries: unknown[] = [];
  const txs: unknown[] = [];
  const fake = (fail: boolean) => ({
    query: async (text: string, params: unknown[]) => {
      queries.push([text, params]);
      return [
        { name: "rider_ai_tools" },
        { name: "riders" },
        { name: "rider_ride_records" },
      ];
    },
    transaction: async (statements: unknown) => {
      txs.push(statements);
      if (fail) throw new Error("SECRET-dsn");
    },
  });
  const accountDbWith = dbMod?.accountDbWith;
  const RIDER_TABLES = dbMod?.RIDER_TABLES;
  const db =
    typeof accountDbWith === "function"
      ? accountDbWith(fake(false))
      : undefined;
  await db?.deleteRider("u1");
  assert.deepEqual(queries, [
    [
      "select name from unnest($1::text[]) as name where to_regclass(name) is not null",
      [RIDER_TABLES],
    ],
  ]);
  assert.deepEqual(txs, [
    [
      {
        text: "delete from rider_ride_records where user_id = $1",
        params: ["u1"],
      },
      { text: "delete from rider_ai_tools where user_id = $1", params: ["u1"] },
      { text: "delete from riders where user_id = $1", params: ["u1"] },
    ],
  ]);
  assert.equal(typeof accountDbWith, "function");
  if (typeof accountDbWith !== "function") return;
  await assert.rejects(accountDbWith(fake(true)).deleteRider("u1"));
});

test("2321-S1 RIDER_TABLES names rider_ride_debriefs between rider_deleted_rides and riders", async () => {
  const { RIDER_TABLES } = await import("./db.js");
  const t: readonly string[] = RIDER_TABLES;
  assert.ok(t.includes("rider_ride_debriefs"));
  assert.equal(
    t.indexOf("rider_ride_debriefs"),
    t.indexOf("rider_deleted_rides") + 1,
  );
  assert.equal(t.indexOf("riders"), t.indexOf("rider_ride_debriefs") + 1);
  assert.equal(t[t.length - 1], "riders");
});

test("2321-S2 deleteRider deletes debriefs before riders and skips a missing debrief table", async () => {
  const { accountDbWith } = await import("./db.js");
  const run = async (names: string[]) => {
    const txs: unknown[] = [];
    await accountDbWith({
      query: async () => names.map((name) => ({ name })),
      transaction: async (statements) => {
        txs.push(statements);
      },
    }).deleteRider("u1");
    return txs;
  };
  assert.deepEqual(await run(["rider_ride_debriefs", "riders"]), [
    [
      {
        text: "delete from rider_ride_debriefs where user_id = $1",
        params: ["u1"],
      },
      { text: "delete from riders where user_id = $1", params: ["u1"] },
    ],
  ]);
  assert.deepEqual(await run(["riders"]), [
    [{ text: "delete from riders where user_id = $1", params: ["u1"] }],
  ]);
});
