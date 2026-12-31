import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { estimatePlanLoad } from "@turbo/core";
import type { RideRecord } from "./rideRecords.js";

const mcp = await import("./mcp.js").catch(() => undefined);
const mod = await import("./mcpPlanAdd.js").catch(() => undefined);
const dbMod = await import("./db.js").catch(() => undefined);

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v))
    : {};
const on = { aiToolsAdd: { value: true, at: 1 }, ftp: { value: 200, at: 1 } };
const OFF =
  'This Rider has not let AI tools add Workouts. They can turn on "Let AI tools add Workouts and plans" in btc Settings, AI tools.';
const NONE =
  "btc has no planned day on that date that this AI tool added and the Rider hasn't changed since.";
const NOW = Date.UTC(2027, 0, 4, 9);

interface Opts {
  settings?: Record<string, { value: unknown; at: number }>;
  changed?: boolean;
  removed?: boolean;
  rides?: RideRecord[];
  allow?: boolean;
}

const world = (opts: Opts) => {
  const changes: unknown[][] = [];
  const removes: unknown[][] = [];
  const takes: unknown[][] = [];
  const order: string[] = [];
  const plans = {
    async takeChanges(...a: unknown[]) {
      takes.push(a);
      order.push("take");
      return opts.allow ?? true;
    },
    async addMade() {
      return [];
    },
    async changeMade(...a: unknown[]) {
      changes.push(a);
      order.push("change");
      return opts.changed ?? true;
    },
    async removeMade(...a: unknown[]) {
      removes.push(a);
      order.push("remove");
      return opts.removed ?? true;
    },
  };
  const existing = {
    async list() {
      return [
        {
          date: "2027-01-05",
          name: "Easy",
          text: "Easy\n-1h 60%",
          load: 40,
          at: 1,
        },
        {
          date: "2027-01-07",
          name: "Mine",
          text: "-1h 60%",
          load: null,
          at: 1,
        },
      ];
    },
  };
  const workouts = {
    async list() {
      return [{ id: "w1", name: "Tempo", text: "Tempo\n-20m 85%", at: 1 }];
    },
  };
  const rides = {
    async listRange() {
      return opts.rides ?? [];
    },
  };
  const tools = mod?.planEditTools?.(
    plans,
    existing,
    workouts,
    rides,
    { allSettings: async () => opts.settings ?? on },
    () => NOW,
  );
  const call = async (tool: string, args: Record<string, unknown>) => {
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
      { verify: async () => ({ userId: "u1", clientId: "c1" }), tools },
    );
    return rec(rec(await r?.json()).result);
  };
  const err = async (tool: string, args: Record<string, unknown>) => {
    const r = await call(tool, args);
    assert.equal(r.isError, true);
    return rec(Array.isArray(r.content) ? r.content[0] : null).text;
  };
  return { changes, removes, takes, order, call, err };
};

test("2371-S2 change_plan_day and remove_plan_day take one change from the daily limit first", async () => {
  const text =
    "AI tools can make at most 100 changes to this Rider's Calendar a day, and this would go over. It starts again at midnight UTC.";
  const move = {
    date: "2027-01-05",
    newDate: "2027-01-06",
    workoutId: "w1",
  };
  const c = world({});
  await c.call("change_plan_day", move);
  assert.deepEqual(c.takes, [["u1", "2027-01-04", 1, 100]]);
  assert.deepEqual(c.order, ["take", "change"]);
  const r = world({});
  await r.call("remove_plan_day", { date: "2027-01-05" });
  assert.deepEqual(r.takes, [["u1", "2027-01-04", 1, 100]]);
  assert.deepEqual(r.order, ["take", "remove"]);
  const cn = world({ allow: false });
  assert.equal(await cn.err("change_plan_day", move), text);
  assert.equal(cn.changes.length, 0);
  const rn = world({ allow: false });
  assert.equal(await rn.err("remove_plan_day", { date: "2027-01-05" }), text);
  assert.equal(rn.removes.length, 0);
});

test("2368-S1 change_plan_day moves a day and swaps or keeps its Workout", async () => {
  const w = world({});
  const r = await w.call("change_plan_day", {
    date: "2027-01-05",
    newDate: "2027-01-06",
    workoutId: "w1",
  });
  assert.deepEqual(r.structuredContent, { date: "2027-01-06", name: "Tempo" });
  assert.deepEqual(w.changes, [
    [
      "u1",
      "c1",
      "2027-01-05",
      {
        date: "2027-01-06",
        name: "Tempo",
        text: "Tempo\n-20m 85%",
        load: estimatePlanLoad("Tempo\n-20m 85%", 200, null),
        at: NOW,
      },
    ],
  ]);
  const k = world({});
  await k.call("change_plan_day", {
    date: "2027-01-05",
    newDate: "2027-01-08",
  });
  assert.deepEqual(k.changes, [
    [
      "u1",
      "c1",
      "2027-01-05",
      {
        date: "2027-01-08",
        name: "Easy",
        text: "Easy\n-1h 60%",
        load: estimatePlanLoad("Easy\n-1h 60%", 200, null),
        at: NOW,
      },
    ],
  ]);
});

test("2368-S2 change_plan_day refuses with the exact reasons", async () => {
  const cases: [Record<string, unknown>, string, Opts?][] = [
    [{ date: "2027-01-03" }, "That day has passed."],
    [
      { date: "2027-01-05", newDate: "2027-01-04" },
      "The Rider has already ridden that day.",
      {
        rides: [
          {
            id: "r1",
            startedAt: Date.UTC(2027, 0, 4, 7),
            durationSeconds: 60,
            load: null,
            source: "app",
            name: "Ride",
            version: 1,
            deleted: false,
            pointer: "p",
          },
        ],
      },
    ],
    [
      { date: "2027-01-05", newDate: "2027-03-29" },
      "That day is not between today and 12 weeks ahead.",
    ],
    [
      { date: "2027-01-05", newDate: "2027-01-07" },
      "The Rider already has a Workout planned that day.",
    ],
    [{ date: "2027-01-05", workoutId: "nope" }, "No Workout with that id."],
    [
      { date: "2027-01-05", name: "Hard", text: "Hard\n-61s 151%" },
      "A Workout from an AI tool can't ask for more than 150% of FTP for over a minute.",
    ],
    [{ date: "2027-01-09" }, NONE],
    [{ date: "2027-01-05" }, NONE, { changed: false }],
    [{ date: "2027-01-05" }, OFF, { settings: {} }],
  ];
  for (const [args, text, opts] of cases) {
    const w = world(opts ?? {});
    assert.equal(await w.err("change_plan_day", args), text);
    assert.equal(w.changes.length, opts?.changed === false ? 1 : 0);
  }
});

test("2368-S3 remove_plan_day removes only what the tool added", async () => {
  const w = world({});
  const r = await w.call("remove_plan_day", { date: "2027-01-05" });
  assert.deepEqual(r.structuredContent, { date: "2027-01-05", removed: true });
  assert.deepEqual(w.removes, [["u1", "c1", "2027-01-05"]]);
  const n = world({ removed: false });
  assert.equal(await n.err("remove_plan_day", { date: "2027-01-05" }), NONE);
  const p = world({});
  assert.equal(
    await p.err("remove_plan_day", { date: "2027-01-03" }),
    "That day has passed.",
  );
  const o = world({ settings: {} });
  assert.equal(await o.err("remove_plan_day", { date: "2027-01-05" }), OFF);
  assert.equal(p.removes.length + o.removes.length, 0);
});

test("2368-S4 the Neon store changes and removes only unchanged rows the tool made", async () => {
  const pg = new PGlite();
  await pg.query(
    "create table rider_plan_records (user_id text not null, date text not null, name text not null, body text not null, load double precision, at double precision not null, primary key (user_id, date))",
  );
  await pg.query(
    "insert into rider_plan_records values ('u1','2027-01-07','Mine','-1h 60%',null,1)",
  );
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const ai = dbMod?.neonAiPlansDb?.("postgres://none", sql);
  const mk = (date: string, madeBy: string) => ({
    date,
    name: "Easy",
    text: "-1h 60%",
    load: 40,
    at: 2,
    planName: "Block",
    madeBy,
    madeByName: "Claude",
  });
  await ai?.addMade("u1", [mk("2027-01-05", "c1"), mk("2027-01-06", "c2")]);
  const row = (date: string) => ({
    date,
    name: "Tempo",
    text: "-20m 85%",
    load: 30,
    at: 3,
  });
  const got = [
    await ai?.changeMade("u1", "c1", "2027-01-05", row("2027-01-08")),
    await ai?.changeMade("u1", "c1", "2027-01-06", row("2027-01-09")),
    await ai?.changeMade("u1", "c1", "2027-01-08", row("2027-01-07")),
    await ai?.removeMade("u1", "c1", "2027-01-07"),
  ];
  assert.deepEqual(got, [true, false, false, false]);
  await dbMod?.neonPlanRecordsDb?.("postgres://none", sql).put("u1", {
    date: "2027-01-08",
    name: "Mine now",
    text: "-30m 80%",
    load: null,
    at: 4,
  });
  assert.equal(await ai?.removeMade("u1", "c1", "2027-01-08"), false);
  const rows = await pg.query(
    "select date, name, plan_name, made_by, rider_changed from rider_plan_records where user_id = 'u1' order by date",
  );
  assert.deepEqual(rows.rows, [
    {
      date: "2027-01-06",
      name: "Easy",
      plan_name: "Block",
      made_by: "c2",
      rider_changed: false,
    },
    {
      date: "2027-01-07",
      name: "Mine",
      plan_name: null,
      made_by: null,
      rider_changed: false,
    },
    {
      date: "2027-01-08",
      name: "Mine now",
      plan_name: "Block",
      made_by: "c1",
      rider_changed: true,
    },
  ]);
});
