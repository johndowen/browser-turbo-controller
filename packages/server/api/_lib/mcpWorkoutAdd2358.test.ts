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

const addWorld = (allSettings: Settings) => {
  const added: unknown[][] = [];
  const store = {
    async add(...a: unknown[]) {
      added.push(a);
    },
    async countMade() {
      return 0;
    },
    async updateMade() {
      return false;
    },
    async removeMade() {
      return false;
    },
  };
  const tools = addMod?.workoutAddTools(
    store,
    { allSettings: async () => allSettings },
    { get: async () => ({ name: "Claude", removed: false }) },
    () => 5000,
    () => "w-new",
  );
  const call = async (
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
          params: { name: "add_workout", arguments: args },
        }),
      }),
      { verify: async () => identity, tools },
    );
    return rec(rec(await r?.json()).result);
  };
  return { added, call };
};
const tempo = { name: "Tempo", text: "Tempo\n-20m 85%" };
const idc = { userId: "u1", clientId: "c1" };

test("2358-S1 an AI tool cannot add a Workout unless the Rider turned it on", async () => {
  const states: Settings[] = [
    {},
    { aiToolsAdd: { value: "true", at: 1 } },
    { aiToolsAdd: { value: false, at: 1 } },
  ];
  for (const s of states) {
    const w = addWorld(s);
    assert.deepEqual(await w.call(idc, tempo), {
      content: [
        {
          type: "text",
          text: 'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.',
        },
      ],
      isError: true,
    });
    assert.equal(w.added.length, 0);
  }
});

test("2358-S2 an allowed AI tool saves a Workout and btc keeps which tool made it", async () => {
  const w = addWorld({ aiToolsAdd: { value: true, at: 1 } });
  const r = await w.call(idc, tempo);
  assert.deepEqual(r.structuredContent, {
    id: "w-new",
    name: "Tempo",
    durationSeconds: 1200,
  });
  assert.deepEqual(w.added, [
    [
      "u1",
      {
        id: "w-new",
        name: "Tempo",
        text: "Tempo\n-20m 85%",
        at: 5000,
        madeBy: "c1",
        madeByName: "Claude",
      },
    ],
  ]);
});

test("2358-S3 a bad add is refused with its reason and saves nothing", async () => {
  const w = addWorld({ aiToolsAdd: { value: true, at: 1 } });
  const err = async (
    id: { userId: string; clientId?: string },
    args: Record<string, unknown>,
  ) => {
    const r = await w.call(id, args);
    assert.equal(r.isError, true);
    return rec(Array.isArray(r.content) ? r.content[0] : null).text;
  };
  assert.equal(
    await err({ userId: "u1" }, tempo),
    "Only an AI tool connected through btc's sign-in can add Workouts.",
  );
  const name = "name must be 1 to 200 characters.";
  assert.equal(await err(idc, { ...tempo, name: "" }), name);
  assert.equal(await err(idc, { ...tempo, name: "x".repeat(201) }), name);
  assert.equal(await err(idc, { text: tempo.text }), name);
  const text = "That Workout's text can't be read.";
  assert.equal(await err(idc, { name: "T", text: "nonsense\n-xx 50%" }), text);
  assert.equal(await err(idc, { name: "T", text: "Tempo" }), text);
  assert.equal(await err(idc, { name: "T" }), text);
  assert.equal(w.added.length, 0);
});

test("2358-S4 the saved row keeps the tool that made it and old rows have none", async () => {
  const pg = new PGlite();
  await pg.query(
    "create table rider_workout_records (user_id text not null, id text not null, name text not null, body text not null, at double precision not null, primary key (user_id, id))",
  );
  await pg.query(
    "insert into rider_workout_records values ('u1','w1','Easy','-1h 60%',1)",
  );
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  await dbMod?.neonAiWorkoutsDb?.("postgres://none", sql).add("u1", {
    id: "w-new",
    name: "Tempo",
    text: "Tempo\n-20m 85%",
    at: 5000,
    madeBy: "c1",
    madeByName: "Claude",
  });
  const rows = await pg.query(
    "select id, name, body, at, made_by, made_by_name from rider_workout_records where user_id = 'u1' order by id",
  );
  assert.deepEqual(rows.rows, [
    {
      id: "w-new",
      name: "Tempo",
      body: "Tempo\n-20m 85%",
      at: 5000,
      made_by: "c1",
      made_by_name: "Claude",
    },
    {
      id: "w1",
      name: "Easy",
      body: "-1h 60%",
      at: 1,
      made_by: null,
      made_by_name: null,
    },
  ]);
});

test("2358-S5 the owner rule says the endpoint changes only what an AI tool added", () => {
  const read = (p: string) => readFileSync(join(repo, p), "utf8");
  const name =
    "A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added";
  const lines = read("CLAUDE.md").split("\n");
  assert.equal(lines.filter((l) => l.startsWith(`- **${name}.**`)).length, 1);
  assert.equal(
    lines.filter((l) =>
      l.startsWith(
        "- **A Rider's AI tool reaches btc only through the read-only MCP endpoint.**",
      ),
    ).length,
    0,
  );
  assert.ok(
    read("docs/owner-rules.md")
      .split("\n")
      .some((l) => l.startsWith(`| ${name}`)),
  );
  const g = JSON.parse(read("scripts/checks/guardrails.json")).filter(
    (e: unknown) => String(rec(e).incident).includes("#1273"),
  );
  assert.equal(rec(g[0]).name, name);
  const w = read("packages/server/cloud/cloudflare/worker.ts")
    .replace(/\s+/g, "")
    .replaceAll(",)", ")");
  assert.ok(
    w.includes(
      "workoutAddTools(neonAiWorkoutsDb(databaseUrl),neonRideSettingsDb(databaseUrl),neonAiToolsDb(databaseUrl),()=>Date.now(),()=>crypto.randomUUID())",
    ),
  );
});
