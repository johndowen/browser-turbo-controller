import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { estimatePlanLoad } from "@turbo/core";
import type { SettingsDb } from "./settings.js";

type Settings = Awaited<ReturnType<SettingsDb["allSettings"]>>;

const mcp = await import("./mcp.js").catch(() => undefined);
const planMod = await import("./mcpPlanAdd.js").catch(() => undefined);
const dbMod = await import("./db.js").catch(() => undefined);
const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v))
    : {};

const NOW = Date.UTC(2027, 0, 4, 9);
const on: Settings = {
  aiToolsAdd: { value: true, at: 1 },
  ftp: { value: 200, at: 1 },
};
const easy = { name: "Easy", text: "Easy\n-1h 60%" };
const idc = { userId: "u1", clientId: "c1" };

const world = (
  allSettings: Settings,
  existing: {
    date: string;
    name: string;
    text: string;
    load: number | null;
    at: number;
  }[] = [],
  rideStarts: number[] = [],
  answer?: string[],
  allow = true,
) => {
  const calls: unknown[][] = [];
  const takes: unknown[][] = [];
  const order: string[] = [];
  const plans = {
    async takeChanges(...a: unknown[]) {
      takes.push(a);
      order.push("take");
      return allow;
    },
    async addMade(userId: string, rows: { date: string }[]) {
      calls.push([userId, rows]);
      order.push("add");
      return answer ?? rows.map((r) => r.date);
    },
    async changeMade() {
      return false;
    },
    async removeMade() {
      return false;
    },
  };
  const tools = planMod?.planAddTools(
    plans,
    { list: async () => existing },
    { list: async () => [{ id: "w1", ...easy, at: 1 }] },
    {
      listRange: async () =>
        rideStarts.map((startedAt) => ({
          id: "r",
          startedAt,
          durationSeconds: 1,
          load: null,
          source: "x",
          name: "r",
          version: 1,
          deleted: false,
          pointer: "p",
        })),
    },
    { allSettings: async () => allSettings },
    { get: async () => ({ name: "Claude", removed: false }) },
    () => NOW,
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
          params: { name: "add_plan", arguments: args },
        }),
      }),
      { verify: async () => identity, tools },
    );
    return rec(rec(await r?.json()).result);
  };
  return { calls, call, takes, order };
};

const errText = (r: Record<string, unknown>) => {
  assert.equal(r.isError, true);
  return rec(Array.isArray(r.content) ? r.content[0] : {}).text;
};

test("2366-S1 add_plan saves the days and answers the added dates sorted", async () => {
  const w = world(on);
  const r = await w.call(idc, {
    name: "Base block",
    days: [
      { date: "2027-01-05", workoutId: "w1" },
      { date: "2027-01-04", name: "Tempo", text: "Tempo\n-20m 85%" },
    ],
  });
  assert.deepEqual(r.structuredContent, {
    added: ["2027-01-04", "2027-01-05"],
    refused: [],
  });
  const row = (date: string, name: string, text: string) => ({
    date,
    name,
    text,
    load: estimatePlanLoad(text, 200, null),
    at: NOW,
    planName: "Base block",
    madeBy: "c1",
    madeByName: "Claude",
  });
  assert.deepEqual(w.calls, [
    [
      "u1",
      [
        row("2027-01-05", "Easy", "Easy\n-1h 60%"),
        row("2027-01-04", "Tempo", "Tempo\n-20m 85%"),
      ],
    ],
  ]);
});

test("2366-S2 add_plan refuses days that are out of range, ridden, planned, unknown, too hard or repeated", async () => {
  const w = world(
    on,
    [{ date: "2027-01-06", name: "Mine", text: "-1h 60%", load: null, at: 1 }],
    [Date.UTC(2027, 0, 4, 7)],
  );
  const r = await w.call(idc, {
    name: "Block",
    days: [
      { date: "2027-01-03", ...easy },
      { date: "2027-01-04", ...easy },
      { date: "2027-01-06", ...easy },
      { date: "2027-03-28", ...easy },
      { date: "2027-03-29", ...easy },
      { date: "2027-01-07", workoutId: "nope" },
      { date: "2027-01-08", name: "Hard", text: "Hard\n-61s 151%" },
      { date: "2027-01-09", ...easy },
      { date: "2027-01-09", ...easy },
    ],
  });
  const range = "That day is not between today and 12 weeks ahead.";
  assert.deepEqual(r.structuredContent, {
    added: ["2027-01-09", "2027-03-28"],
    refused: [
      { date: "2027-01-03", reason: range },
      { date: "2027-01-04", reason: "The Rider has already ridden that day." },
      {
        date: "2027-01-06",
        reason: "The Rider already has a Workout planned that day.",
      },
      { date: "2027-03-29", reason: range },
      { date: "2027-01-07", reason: "No Workout with that id." },
      {
        date: "2027-01-08",
        reason:
          "A Workout from an AI tool can't ask for more than 150% of FTP for over a minute.",
      },
      { date: "2027-01-09", reason: "That day is already in this plan." },
    ],
  });
  const rows = w.calls[0]?.[1];
  assert.equal(w.calls.length, 1);
  assert.deepEqual(Array.isArray(rows) ? rows.map((x) => rec(x).date) : [], [
    "2027-03-28",
    "2027-01-09",
  ]);
});

test("2366-S3 add_plan refuses a Rider who has not allowed it and bad input, and a lost race", async () => {
  const days = [
    { date: "2027-01-05", workoutId: "w1" },
    { date: "2027-01-04", name: "Tempo", text: "Tempo\n-20m 85%" },
  ];
  const off = world({});
  assert.equal(
    errText(await off.call(idc, { name: "B", days })),
    'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.',
  );
  const w = world(on);
  assert.equal(
    errText(await w.call({ userId: "u1" }, { name: "B", days })),
    "Only an AI tool connected through btc's sign-in can add Workouts.",
  );
  assert.equal(
    errText(await w.call(idc, { name: "", days })),
    "name must be 1 to 200 characters.",
  );
  const bad =
    "days must be 1 to 84 days, each with a date and either a workoutId or a name and text.";
  const many = Array.from({ length: 85 }, (_, i) => ({
    date: `2027-01-${String(i + 1).padStart(2, "0")}`,
    workoutId: "w1",
  }));
  for (const d of [undefined, [], many, [{ date: "2027-01-05" }]])
    assert.equal(errText(await w.call(idc, { name: "B", days: d })), bad);
  assert.equal(w.calls.length, 0);
  assert.equal(off.calls.length, 0);
  const race = world(on, [], [], ["2027-01-05"]);
  assert.deepEqual(
    (await race.call(idc, { name: "B", days })).structuredContent,
    {
      added: ["2027-01-05"],
      refused: [
        {
          date: "2027-01-04",
          reason: "The Rider already has a Workout planned that day.",
        },
      ],
    },
  );
});

test("2366-S4 addMade saves in one statement and skips a day the Rider has", async () => {
  const pg = new PGlite();
  await pg.query(
    "create table rider_plan_records (user_id text not null, date text not null, name text not null, body text not null, load double precision, at double precision not null, primary key (user_id, date))",
  );
  await pg.query(
    "insert into rider_plan_records values ('u1','2027-01-06','Mine','-1h 60%',null,1)",
  );
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const mk = (date: string) => ({
    date,
    name: "Tempo",
    text: "-20m 85%",
    load: 30,
    at: 5,
    planName: "Block",
    madeBy: "c1",
    madeByName: "Claude",
  });
  const got = await dbMod
    ?.neonAiPlansDb?.("postgres://none", sql)
    .addMade("u1", [mk("2027-01-05"), mk("2027-01-06")]);
  assert.deepEqual(got, ["2027-01-05"]);
  const rows = await pg.query(
    "select date, name, body, load, at, plan_name, made_by, made_by_name, rider_changed from rider_plan_records where user_id = 'u1' order by date",
  );
  assert.deepEqual(rows.rows, [
    {
      date: "2027-01-05",
      name: "Tempo",
      body: "-20m 85%",
      load: 30,
      at: 5,
      plan_name: "Block",
      made_by: "c1",
      made_by_name: "Claude",
      rider_changed: false,
    },
    {
      date: "2027-01-06",
      name: "Mine",
      body: "-1h 60%",
      load: null,
      at: 1,
      plan_name: null,
      made_by: null,
      made_by_name: null,
      rider_changed: false,
    },
  ]);
});

test("2366-S5 the owner rule and the worker name the plan tool", () => {
  const rule = readFileSync(join(repo, "CLAUDE.md"), "utf8")
    .split("\n")
    .find((l) =>
      l.startsWith(
        "- **A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added.**",
      ),
    );
  assert.ok(
    rule?.includes(
      "changes nothing except Workouts and planned days it adds, edits or removes while the Rider allows it",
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
      "planAddTools(neonAiPlansDb(databaseUrl),neonPlanRecordsDb(databaseUrl),neonWorkoutRecordsDb(databaseUrl),neonRideRecordsDb(databaseUrl),neonRideSettingsDb(databaseUrl),neonAiToolsDb(databaseUrl),()=>Date.now(),intervalsSend)",
    ),
  );
});

const LIMIT_TEXT =
  "AI tools can make at most 100 changes to this Rider's Calendar a day, and this would go over. It starts again at midnight UTC.";

test("2371-S1 add_plan takes its changes from the daily limit before it saves", async () => {
  const days = [
    { date: "2027-01-05", workoutId: "w1" },
    { date: "2027-01-04", name: "Tempo", text: "Tempo\n-20m 85%" },
  ];
  const ok = world(on);
  const r = await ok.call(idc, { name: "Base block", days });
  assert.deepEqual(r.structuredContent, {
    added: ["2027-01-04", "2027-01-05"],
    refused: [],
  });
  assert.deepEqual(ok.takes, [["u1", "2027-01-04", 2, 100]]);
  assert.deepEqual(ok.order, ["take", "add"]);
  const no = world(on, [], [], undefined, false);
  const e = await no.call(idc, { name: "Base block", days });
  assert.equal(errText(e), LIMIT_TEXT);
  assert.equal(no.calls.length, 0);
  const refused = world(on);
  await refused.call(idc, {
    name: "Base block",
    days: [{ date: "2027-01-03", workoutId: "w1" }],
  });
  assert.equal(refused.takes.length, 0);
});

test("2371-S3 takeChanges counts a Rider's changes a day and refuses what goes over", async () => {
  const pg = new PGlite();
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const ai = dbMod?.neonAiPlansDb?.("postgres://none", sql) as
    | { takeChanges?: (...a: unknown[]) => Promise<boolean> }
    | undefined;
  const got = [
    await ai?.takeChanges?.("u1", "2027-01-04", 84, 100),
    await ai?.takeChanges?.("u1", "2027-01-04", 16, 100),
    await ai?.takeChanges?.("u1", "2027-01-04", 1, 100),
    await ai?.takeChanges?.("u2", "2027-01-04", 1, 100),
    await ai?.takeChanges?.("u1", "2027-01-05", 1, 100),
    await ai?.takeChanges?.("u1", "2027-01-05", 101, 100),
  ];
  assert.deepEqual(got, [true, true, false, true, true, false]);
  const rows = await pg.query(
    "select user_id, day, kind, count from rider_ai_daily order by user_id, day",
  );
  assert.deepEqual(rows.rows, [
    { user_id: "u1", day: "2027-01-04", kind: "calendar", count: 100 },
    { user_id: "u1", day: "2027-01-05", kind: "calendar", count: 1 },
    { user_id: "u2", day: "2027-01-04", kind: "calendar", count: 1 },
  ]);
});
