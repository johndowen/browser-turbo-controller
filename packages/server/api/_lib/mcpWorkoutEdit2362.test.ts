import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { SettingsDb } from "./settings.js";

type Settings = Awaited<ReturnType<SettingsDb["allSettings"]>>;

const mcp = await import("./mcp.js").catch(() => undefined);
const addMod = await import("./mcpWorkoutAdd.js").catch(() => undefined);
const dbMod = await import("./db.js").catch(() => undefined);
const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v))
    : {};
const on: Settings = {
  aiToolsAdd: { value: true, at: 1 },
  ftp: { value: 200, at: 1 },
};
const NOT_FOUND =
  "btc has no Workout with that id that this AI tool made and the Rider hasn't changed since.";
const OFF =
  'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.';

const world = (allSettings: Settings, updated: boolean, removed: boolean) => {
  const updates: unknown[][] = [];
  const removes: unknown[][] = [];
  const store = {
    async add() {},
    async countMade() {
      return 0;
    },
    async updateMade(...a: unknown[]) {
      updates.push(a);
      return updated;
    },
    async removeMade(...a: unknown[]) {
      removes.push(a);
      return removed;
    },
  };
  const tools = addMod?.workoutEditTools?.(
    store,
    { allSettings: async () => allSettings },
    () => 7000,
  );
  const call = async (
    tool: string,
    identity: { userId: string; clientId?: string },
    args: Record<string, unknown>,
  ) => {
    const r = await mcp?.handleMcp(
      new Request("https://btc.example/api/mcp", {
        method: "POST",
        headers: { authorization: "Bearer t" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: tool, arguments: args },
        }),
      }),
      { verify: async () => identity, tools },
    );
    return rec(rec(await r?.json()).result);
  };
  const err = async (
    tool: string,
    identity: { userId: string; clientId?: string },
    args: Record<string, unknown>,
  ) => {
    const r = await call(tool, identity, args);
    assert.equal(r.isError, true);
    return rec(Array.isArray(r.content) ? r.content[0] : null).text;
  };
  return { updates, removes, call, err };
};
const idc = { userId: "u1", clientId: "c1" };
const tempo = { id: "w2", name: "Tempo", text: "Tempo\n-20m 85%" };

test("2362-S1 an AI tool edits a Workout it made", async () => {
  const w = world(on, true, true);
  const r = await w.call("edit_workout", idc, tempo);
  assert.deepEqual(r.structuredContent, {
    id: "w2",
    name: "Tempo",
    durationSeconds: 1200,
  });
  assert.deepEqual(w.updates, [
    [
      "u1",
      "c1",
      { id: "w2", name: "Tempo", text: "Tempo\n-20m 85%", at: 7000 },
    ],
  ]);
});

test("2362-S2 a bad edit is refused with its reason and changes nothing", async () => {
  assert.equal(
    await world(on, false, false).err("edit_workout", idc, tempo),
    NOT_FOUND,
  );
  const w = world(on, true, true);
  const off = world({}, true, true);
  assert.equal(await off.err("edit_workout", idc, tempo), OFF);
  assert.equal(
    await w.err("edit_workout", { userId: "u1" }, tempo),
    "Only an AI tool connected through btc's sign-in can add Workouts.",
  );
  assert.equal(
    await w.err("edit_workout", idc, { ...tempo, text: "Hard\n-61s 151%" }),
    "A Workout from an AI tool can't ask for more than 150% of FTP for over a minute.",
  );
  assert.equal(
    await w.err("edit_workout", idc, {
      ...tempo,
      text: "Long\n-4h 60%\n-1s 60%",
    }),
    "A Workout from an AI tool can be at most 4 hours long.",
  );
  assert.equal(
    await w.err("edit_workout", idc, { ...tempo, id: 42 }),
    NOT_FOUND,
  );
  assert.equal(
    await w.err("edit_workout", idc, { name: "T", text: "T\n-20m 85%" }),
    NOT_FOUND,
  );
  assert.equal(w.updates.length, 0);
  assert.equal(off.updates.length, 0);
});

test("2362-S3 an AI tool removes a Workout it made", async () => {
  const w = world(on, true, true);
  const r = await w.call("remove_workout", idc, { id: "w2" });
  assert.deepEqual(r.structuredContent, { id: "w2", removed: true });
  assert.deepEqual(w.removes, [["u1", "c1", "w2"]]);
  assert.equal(
    await world(on, true, false).err("remove_workout", idc, { id: "w2" }),
    NOT_FOUND,
  );
  const off = world({}, true, true);
  assert.equal(await off.err("remove_workout", idc, { id: "w2" }), OFF);
  assert.equal(off.removes.length, 0);
});

test("2362-S4 only a Workout the Rider hasn't changed can be edited or removed", async () => {
  const db = new PGlite();
  const s = async (strings: TemplateStringsArray, ...v: unknown[]) => {
    let q = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) q += `$${i}${strings[i]}`;
    return (await db.query<Record<string, unknown>>(q, v)).rows;
  };
  await db.exec(`create table rider_workout_records (
    user_id text not null, id text not null, name text not null,
    body text not null, at double precision not null,
    primary key (user_id, id))`);
  await db.exec(
    `insert into rider_workout_records values ('u1','w1','Mine','-1h 60%',1)`,
  );
  const ai = dbMod?.neonAiWorkoutsDb("postgres://none", s);
  for (const id of ["w2", "w3"])
    await ai?.add("u1", {
      id,
      name: "Tempo",
      text: "-20m 85%",
      at: 2,
      madeBy: id === "w2" ? "c1" : "c2",
      madeByName: "Claude",
    });
  const e = { name: "Edited", text: "-30m 80%", at: 3 };
  const got = [
    await ai?.updateMade("u1", "c1", { id: "w2", ...e }),
    await ai?.updateMade("u1", "c1", { id: "w3", ...e }),
    await ai?.updateMade("u1", "c1", { id: "w1", ...e }),
    await ai?.removeMade("u1", "c1", "w3"),
    await ai?.removeMade("u1", "c1", "w1"),
  ];
  assert.deepEqual(got, [true, false, false, false, false]);
  await dbMod
    ?.neonWorkoutRecordsDb("postgres://none", s)
    .put("u1", { id: "w2", name: "Mine now", text: "-30m 80%", at: 4 });
  assert.equal(await ai?.removeMade("u1", "c1", "w2"), false);
  const rows = (
    await db.query(
      "select id, name, body, made_by, made_by_name, rider_changed from rider_workout_records where user_id = 'u1' order by id",
    )
  ).rows;
  assert.deepEqual(rows, [
    {
      id: "w1",
      name: "Mine",
      body: "-1h 60%",
      made_by: null,
      made_by_name: null,
      rider_changed: false,
    },
    {
      id: "w2",
      name: "Mine now",
      body: "-30m 80%",
      made_by: "c1",
      made_by_name: "Claude",
      rider_changed: true,
    },
    {
      id: "w3",
      name: "Tempo",
      body: "-20m 85%",
      made_by: "c2",
      made_by_name: "Claude",
      rider_changed: false,
    },
  ]);
});

test("2362-S5 the owner rule and the worker name the edit tools", () => {
  const rule = readFileSync(join(repo, "CLAUDE.md"), "utf8")
    .split("\n")
    .find((l) =>
      l.startsWith(
        "- **A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added.**",
      ),
    );
  assert.ok(
    rule?.includes(
      "changes nothing except Workouts and planned days it adds, edits or removes while the Rider allows it, and it edits or removes only those it added that the Rider hasn't changed since.",
    ),
  );
  const w = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replaceAll(",)", ")");
  assert.ok(
    w.includes(
      "workoutEditTools(neonAiWorkoutsDb(databaseUrl),neonRideSettingsDb(databaseUrl),()=>Date.now())",
    ),
  );
});
