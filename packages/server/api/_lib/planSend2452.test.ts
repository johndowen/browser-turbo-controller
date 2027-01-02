import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { handleCalendarRange } from "./calendarRange.js";
import * as planDb from "./db.js";
import { neonRideSettingsDb, neonSettingRecordsDb } from "./db.js";
import { sendPlanChange } from "./intervalsCalendar.js";
import { handleMcp } from "./mcp.js";
import { planAddTools, planEditTools } from "./mcpPlanAdd.js";
import { handlePlanRecords } from "./planRecords.js";
import { handleSettingRecords } from "./settingRecords.js";
import type { SettingsDb } from "./settings.js";
import { tokenCrypto } from "./tokenCrypto.js";

const crypto = tokenCrypto(`1:${Buffer.alloc(32, 7).toString("base64")}`);
const NOW = Date.parse("2027-01-02T10:00:00Z");
const SECRET = "k3y-never-shown";
const st = (value: unknown) => ({ value, at: 1 });
const conn = st(
  crypto.encrypt(JSON.stringify({ athleteId: "i123", apiKey: SECRET })),
);
const ON = {
  intervalsCalendar: st(true),
  thresholdHeartRate: st(175),
  intervals: conn,
};
const BASE = "https://intervals.icu/api/v1/athlete/i123/events/bulk";
const headers = {
  Authorization: `Basic ${btoa(`API_KEY:${SECRET}`)}`,
  "Content-Type": "application/json",
};

const world = (
  opts: {
    settings?: () => Promise<Record<string, { value: unknown; at: number }>>;
    ridden?: boolean;
    fetchImpl?: () => Promise<Response>;
    rest?: string[];
    noCrypto?: boolean;
  } = {},
) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const laters: Promise<unknown>[] = [];
  const deps = {
    auth: { verify: async () => ({ userId: "u1" }) },
    db: {
      list: async () => [],
      put: async () => undefined,
      remove: async () => undefined,
      removePlanRest: async () => opts.rest ?? [],
    },
    rides: {
      listRange: async () =>
        opts.ridden ? [{ startedAt: Date.parse("2027-01-02T07:00:00Z") }] : [],
    },
    settings: { allSettings: opts.settings ?? (async () => ON) },
    crypto: opts.noCrypto ? undefined : crypto,
    fetch: async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return opts.fetchImpl ? opts.fetchImpl() : Response.json([]);
    },
    later: (p: Promise<unknown>) => {
      laters.push(p);
    },
  };
  const call = (
    method: string,
    query: { id?: string; plan?: string },
    body: unknown = null,
  ) =>
    handlePlanRecords(
      { method, authorization: "Bearer t", query, body, now: NOW },
      deps,
    );
  const put = (date: string, name: string, text: string) =>
    call("PUT", {}, { date, name, text, load: 50, at: NOW - 1000 });
  return { calls, laters, call, put };
};
const ok = { status: 200, body: { ok: true } };

test("2452-S1 a PUT answers before intervals.icu is asked, then one upsert goes", async () => {
  let release: (v: typeof ON) => void = () => undefined;
  const gate = new Promise<typeof ON>((r) => {
    release = r;
  });
  const w = world({ settings: () => gate });
  const out = await w.put(
    "2027-01-05",
    "Long HR",
    "Steady\n-20m 140bpm\n-45m Z2 HR",
  );
  assert.deepEqual(out, ok);
  assert.equal(w.calls.length, 0);
  assert.equal(w.laters.length, 1);
  release(ON);
  await w.laters[0];
  assert.equal(w.calls.length, 1);
  const c = w.calls[0];
  assert.equal(c?.url, `${BASE}?upsert=true`);
  assert.equal(c?.init.method, "POST");
  assert.deepEqual(c?.init.headers, headers);
  assert.deepEqual(JSON.parse(String(c?.init.body)), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-05T00:00:00",
      type: "Ride",
      name: "Long HR",
      description: "- 20m 60%\n- 45m 65%",
      external_id: "btc-2027-01-05",
    },
  ]);
  assert.ok(!JSON.stringify(out).includes(SECRET));

  const t = world();
  assert.deepEqual(await t.put("2027-01-02", "Today", "-40m 70%"), ok);
  await Promise.all(t.laters);
  assert.equal(t.calls.length, 1);
  assert.deepEqual(JSON.parse(String(t.calls[0]?.init.body)), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-02T00:00:00",
      type: "Ride",
      name: "Today",
      description: "- 40m 70%",
      external_id: "btc-2027-01-02",
    },
  ]);
  const past = world();
  assert.deepEqual(await past.put("2027-01-01", "Past", "-40m 70%"), ok);
  await Promise.all(past.laters);
  const ridden = world({ ridden: true });
  assert.deepEqual(await ridden.put("2027-01-02", "Today", "-40m 70%"), ok);
  await Promise.all(ridden.laters);
  assert.equal(past.calls.length + ridden.calls.length, 0);
});

test("2452-S2 a moved day upserts the new day then deletes the old one", async () => {
  const w = world();
  await w.put(
    "2027-01-06",
    "Sweet spot",
    "-10m ramp 50-75%\n\n3x\n-5m 90%\n-2m 50%",
  );
  assert.deepEqual(await w.call("DELETE", { id: "2027-01-03" }), ok);
  await Promise.all(w.laters);
  assert.equal(w.calls.length, 2);
  assert.equal(w.calls[0]?.url, `${BASE}?upsert=true`);
  assert.deepEqual(JSON.parse(String(w.calls[0]?.init.body)), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-06T00:00:00",
      type: "Ride",
      name: "Sweet spot",
      description: "- 10m ramp 50-75%\n\n3x\n- 5m 90%\n- 2m 50%",
      external_id: "btc-2027-01-06",
    },
  ]);
  assert.equal(w.calls[1]?.url, `${BASE}-delete`);
  assert.equal(w.calls[1]?.init.method, "PUT");
  assert.deepEqual(w.calls[1]?.init.headers, headers);
  assert.equal(
    w.calls[1]?.init.body,
    JSON.stringify([{ external_id: "btc-2027-01-03" }]),
  );
  const past = world();
  await past.call("DELETE", { id: "2027-01-01" });
  const ridden = world({ ridden: true });
  await ridden.call("DELETE", { id: "2027-01-02" });
  await Promise.all([...past.laters, ...ridden.laters]);
  assert.equal(past.calls.length + ridden.calls.length, 0);
});

test("2452-S3 Remove plan deletes the removed days in one request", async () => {
  const days = ["2027-01-03", "2027-01-05", "2027-01-09"];
  const w = world({ rest: days });
  assert.deepEqual(await w.call("DELETE", { plan: "2027-01-03" }), {
    status: 200,
    body: { ok: true, removed: 3 },
  });
  await Promise.all(w.laters);
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0]?.url, `${BASE}-delete`);
  assert.equal(w.calls[0]?.init.method, "PUT");
  assert.deepEqual(
    JSON.parse(String(w.calls[0]?.init.body)),
    days.map((d) => ({ external_id: `btc-${d}` })),
  );
  const none = world({ rest: [] });
  assert.deepEqual(await none.call("DELETE", { plan: "2027-01-03" }), {
    status: 200,
    body: { ok: true, removed: 0 },
  });
  await Promise.all(none.laters);
  assert.equal(none.calls.length, 0);
});

test("2452-S4 nothing is sent when off or unconnected, and a failure is silent", async () => {
  const cases: {
    settings: Record<string, { value: unknown; at: number }>;
    noCrypto?: boolean;
  }[] = [
    { settings: { intervals: conn } },
    { settings: { intervalsCalendar: st(true) } },
    { settings: { intervalsCalendar: st("true"), intervals: conn } },
    { settings: ON, noCrypto: true },
  ];
  for (const c of cases) {
    const w = world({ settings: async () => c.settings, noCrypto: c.noCrypto });
    const a = await w.put("2027-01-05", "Easy", "-30m 60%");
    const b = await w.call("DELETE", { id: "2027-01-06" });
    await Promise.all(w.laters);
    assert.deepEqual([a, b], [ok, ok]);
    assert.equal(w.calls.length, 0);
  }
  const fails = [
    async () => new Response(SECRET, { status: 500 }),
    async () => {
      throw new Error(`fetch failed ${SECRET}`);
    },
  ];
  for (const fetchImpl of fails) {
    const w = world({ fetchImpl });
    const a = await w.put("2027-01-05", "Easy", "-30m 60%");
    const b = await w.call("DELETE", { id: "2027-01-06" });
    assert.deepEqual([a, b], [ok, ok]);
    assert.deepEqual(await Promise.all(w.laters), [undefined, undefined]);
    assert.equal(w.calls.length, 2);
    assert.ok(!JSON.stringify([a, b]).includes(SECRET));
  }
});

test("2452-S5 the saved switch and connection are read from the database", async () => {
  const pg = new PGlite();
  const build = () => ({
    query: async (t: string, p?: unknown[]) => (await pg.query(t, p)).rows,
  });
  const url = "postgres://x";
  const saved = await handleSettingRecords(
    {
      method: "PUT",
      authorization: "Bearer t",
      body: {
        settings: [
          { key: "intervalsCalendar", value: true, at: 1 },
          {
            key: "intervals",
            value: { athleteId: "i123", apiKey: SECRET },
            at: 1,
          },
        ],
      },
      now: NOW,
    },
    {
      auth: { verify: async () => ({ userId: "u1" }) },
      db: neonSettingRecordsDb(url, build),
      crypto,
    },
  );
  assert.equal(saved.status, 200);
  const calls: { url: string; init: RequestInit }[] = [];
  await sendPlanChange(
    {
      settings: neonRideSettingsDb(url, build),
      crypto,
      fetch: async (u: unknown, init?: RequestInit) => {
        calls.push({ url: String(u), init: init ?? {} });
        return Response.json([]);
      },
      now: NOW,
      userId: "u1",
    },
    {
      put: [{ date: "2027-01-05", name: "Easy", text: "-30m 60%" }],
      remove: [],
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, `${BASE}?upsert=true`);
  assert.equal(calls[0]?.init.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-05T00:00:00",
      type: "Ride",
      name: "Easy",
      description: "- 30m 60%",
      external_id: "btc-2027-01-05",
    },
  ]);
});

const TNOW = Date.parse("2027-01-04T09:00:00Z");
const sc = (o: unknown): unknown =>
  typeof o === "object" && o !== null && "structuredContent" in o
    ? o.structuredContent
    : undefined;
const setup = (
  opts: {
    settings?: () => Promise<Record<string, { value: unknown; at: number }>>;
    ridden?: boolean;
    made?: boolean;
    addMade?: string[];
    fetchImpl?: () => Promise<Response>;
    noCrypto?: boolean;
  } = {},
) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const laters: Promise<unknown>[] = [];
  const made = opts.made ?? true;
  const plans = {
    takeChanges: async () => true,
    addMade: async (_u: string, rows: { date: string }[]) =>
      opts.addMade ?? rows.map((r) => r.date),
    changeMade: async () => made,
    removeMade: async () => made,
  };
  const existing = {
    list: async () => [
      {
        date: "2027-01-04",
        name: "Today",
        text: "-40m 70%",
        load: null,
        at: 1,
      },
      {
        date: "2027-01-05",
        name: "Easy",
        text: "Easy\n-1h 60%",
        load: null,
        at: 1,
      },
    ],
  };
  const workouts = {
    list: async () => [
      { id: "w1", name: "Tempo", text: "Tempo\n-20m 85%", at: 1 },
    ],
  };
  const rides = {
    listRange: async () =>
      opts.ridden
        ? [
            {
              id: "r",
              startedAt: Date.parse("2027-01-04T07:00:00Z"),
              durationSeconds: 1,
              load: null,
              source: "x",
              name: "r",
              version: 1,
              deleted: false,
              pointer: "p",
            },
          ]
        : [],
  };
  const tool = {
    allSettings: async () => ({
      aiToolsAdd: st(true),
      ftp: st(200),
      thresholdHeartRate: st(175),
    }),
  };
  const intervals = {
    crypto: opts.noCrypto ? undefined : crypto,
    settings: { allSettings: opts.settings ?? (async () => ON) },
    fetch: async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return opts.fetchImpl ? opts.fetchImpl() : Response.json([]);
    },
    later: (p: Promise<unknown>) => {
      laters.push(p);
    },
  };
  const tools = [
    ...planAddTools(
      plans,
      existing,
      workouts,
      rides,
      tool,
      { get: async () => ({ name: "AI", removed: false }) },
      () => TNOW,
      intervals,
    ),
    ...planEditTools(
      plans,
      existing,
      workouts,
      rides,
      tool,
      () => TNOW,
      intervals,
    ),
  ];
  const run = async (name: string, args: Record<string, unknown>) => {
    const r = await handleMcp(
      new Request("https://btc.example/api/mcp", {
        method: "POST",
        headers: { authorization: "Bearer t" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
      { verify: async () => ({ userId: "u1", clientId: "c1" }), tools },
    );
    const j: unknown = await r.json();
    const result =
      typeof j === "object" && j !== null && "result" in j ? j.result : null;
    return { out: sc(result), text: JSON.stringify(result) };
  };
  return { calls, laters, run };
};
const ev = (date: string, name: string, description: string) => ({
  category: "WORKOUT",
  start_date_local: `${date}T00:00:00`,
  type: "Ride",
  name,
  description,
  external_id: `btc-${date}`,
});
const DEL = `${BASE}-delete`;

test("2453-S1 add_plan answers before intervals.icu is asked, then one upsert of the added days goes", async () => {
  let release: (v: typeof ON) => void = () => undefined;
  const gate = new Promise<typeof ON>((r) => {
    release = r;
  });
  const w = setup({ settings: () => gate });
  const args = {
    name: "Base block",
    days: [
      {
        date: "2027-01-06",
        name: "Long HR",
        text: "Steady\n-20m 140bpm\n-45m Z2 HR",
      },
      { date: "2027-01-07", workoutId: "w1" },
      { date: "2027-01-03", name: "Past", text: "-30m 60%" },
    ],
  };
  const r = await w.run("add_plan", args);
  assert.deepEqual(r.out, {
    added: ["2027-01-06", "2027-01-07"],
    refused: [
      {
        date: "2027-01-03",
        reason: "That day is not between today and 12 weeks ahead.",
      },
    ],
  });
  assert.equal(w.calls.length, 0);
  assert.equal(w.laters.length, 1);
  release(ON);
  await w.laters[0];
  assert.equal(w.calls.length, 1);
  const c = w.calls[0];
  assert.equal(c?.url, `${BASE}?upsert=true`);
  assert.equal(c?.init.method, "POST");
  assert.deepEqual(c?.init.headers, headers);
  assert.deepEqual(JSON.parse(String(c?.init.body)), [
    ev("2027-01-06", "Long HR", "- 20m 60%\n- 45m 65%"),
    ev("2027-01-07", "Tempo", "- 20m 85%"),
  ]);
  assert.ok(!r.text.includes(SECRET) && !r.text.includes("intervals"));

  const o = setup({ addMade: ["2027-01-06"] });
  await o.run("add_plan", args);
  await Promise.all(o.laters);
  assert.equal(o.calls.length, 1);
  assert.deepEqual(JSON.parse(String(o.calls[0]?.init.body)), [
    ev("2027-01-06", "Long HR", "- 20m 60%\n- 45m 65%"),
  ]);
});

test("2453-S2 change_plan_day upserts the new day, then deletes the old one only when moved", async () => {
  const w = setup();
  const r = await w.run("change_plan_day", {
    date: "2027-01-05",
    newDate: "2027-01-08",
    workoutId: "w1",
  });
  assert.deepEqual(r.out, { date: "2027-01-08", name: "Tempo" });
  await Promise.all(w.laters);
  assert.equal(w.calls.length, 2);
  assert.equal(w.calls[0]?.url, `${BASE}?upsert=true`);
  assert.equal(w.calls[0]?.init.method, "POST");
  assert.deepEqual(JSON.parse(String(w.calls[0]?.init.body)), [
    ev("2027-01-08", "Tempo", "- 20m 85%"),
  ]);
  assert.equal(w.calls[1]?.url, DEL);
  assert.equal(w.calls[1]?.init.method, "PUT");
  assert.deepEqual(w.calls[1]?.init.headers, headers);
  assert.deepEqual(JSON.parse(String(w.calls[1]?.init.body)), [
    { external_id: "btc-2027-01-05" },
  ]);

  const n = setup();
  await n.run("change_plan_day", {
    date: "2027-01-05",
    name: "Easy",
    text: "Easy\n-50m 62%",
  });
  await Promise.all(n.laters);
  assert.equal(n.calls.length, 1);
  assert.deepEqual(JSON.parse(String(n.calls[0]?.init.body)), [
    ev("2027-01-05", "Easy", "- 50m 62%"),
  ]);

  const t = setup({ ridden: true });
  await t.run("change_plan_day", { date: "2027-01-04", newDate: "2027-01-09" });
  await Promise.all(t.laters);
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0]?.url, `${BASE}?upsert=true`);
  assert.deepEqual(JSON.parse(String(t.calls[0]?.init.body)), [
    ev("2027-01-09", "Today", "- 40m 70%"),
  ]);
});

test("2453-S3 remove_plan_day deletes the day from intervals.icu unless today is ridden", async () => {
  const w = setup();
  const r = await w.run("remove_plan_day", { date: "2027-01-05" });
  assert.deepEqual(r.out, { date: "2027-01-05", removed: true });
  await Promise.all(w.laters);
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0]?.url, DEL);
  assert.equal(w.calls[0]?.init.method, "PUT");
  assert.deepEqual(w.calls[0]?.init.headers, headers);
  assert.deepEqual(JSON.parse(String(w.calls[0]?.init.body)), [
    { external_id: "btc-2027-01-05" },
  ]);

  const t = setup({ ridden: true });
  const o = await t.run("remove_plan_day", { date: "2027-01-04" });
  assert.deepEqual(o.out, { date: "2027-01-04", removed: true });
  await Promise.all(t.laters);
  assert.equal(t.calls.length, 0);
});

test("2453-S4 nothing is sent when off, unconnected or unchanged, and a failure is silent", async () => {
  const quiet: Parameters<typeof setup>[0][] = [
    { settings: async () => ({ intervals: conn }) },
    { settings: async () => ({ intervalsCalendar: st(true) }) },
    { settings: async () => ({ ...ON, intervalsCalendar: st("true") }) },
    { noCrypto: true },
    { made: false },
  ];
  for (const o of quiet) {
    const w = setup(o);
    await w.run("change_plan_day", {
      date: "2027-01-05",
      newDate: "2027-01-08",
      workoutId: "w1",
    });
    await w.run("remove_plan_day", { date: "2027-01-06" });
    await Promise.all(w.laters);
    assert.equal(w.calls.length, 0);
  }
  for (const fetchImpl of [
    async () => new Response(SECRET, { status: 500 }),
    async (): Promise<Response> => {
      throw new Error(`fetch failed ${SECRET}`);
    },
  ]) {
    const w = setup({ fetchImpl });
    const a = await w.run("change_plan_day", {
      date: "2027-01-05",
      name: "Easy",
      text: "Easy\n-50m 62%",
    });
    const b = await w.run("remove_plan_day", { date: "2027-01-06" });
    assert.deepEqual(
      [a.out, b.out],
      [
        { date: "2027-01-05", name: "Easy" },
        { date: "2027-01-06", removed: true },
      ],
    );
    assert.deepEqual(await Promise.all(w.laters), [undefined, undefined]);
    assert.equal(w.calls.length, 2);
    for (const x of [a, b])
      assert.ok(!x.text.includes(SECRET) && !x.text.includes("intervals"));
  }
});

test("2455-S1 GET counts and DELETE removes the upcoming days", async () => {
  const { handleIntervalsCalendar } = await import("./intervalsCalendar.js");
  const plans = [
    { name: "Past", text: "-30m 60%", date: "2027-01-01" },
    {
      name: "Long HR",
      text: "Steady\n-20m 140bpm\n-45m Z2 HR",
      date: "2027-01-05",
    },
    { name: "Today", text: "-40m 70%", date: "2027-01-02" },
    {
      name: "Sweet spot",
      text: "-10m ramp 50-75%\n\n3x\n-5m 90%\n-2m 50%",
      date: "2027-01-03",
    },
  ].map((p) => ({ ...p, load: null, at: 1 }));
  for (const ridden of [true, false]) {
    const calls: { url: string; init: RequestInit }[] = [];
    let puts = 0;
    const settingsDb: SettingsDb = {
      allSettings: async () => ({
        intervalsCalendar: st(false),
        intervals: conn,
      }),
      putSetting: async () => {
        puts++;
      },
    };
    const go = (
      method: string,
      authorization: string | undefined = "Bearer t1",
    ) =>
      handleIntervalsCalendar(
        { method, authorization, query: { tz: "0" }, now: NOW },
        {
          auth: {
            verify: async (t: string) => (t === "t1" ? { userId: "u1" } : null),
          },
          crypto,
          settings: settingsDb,
          plans: { list: async () => plans },
          rides: {
            listRecords: async () => [],
            getRecord: async () => null,
            putRecord: async () => undefined,
            listRange: async () =>
              ridden
                ? [
                    {
                      id: "r1",
                      startedAt: Date.parse("2027-01-02T07:00:00Z"),
                      durationSeconds: 60,
                      load: null,
                      source: "btc",
                      name: "Ride",
                      version: 1,
                      deleted: false,
                      pointer: "p",
                    },
                  ]
                : [],
          },
          fetch: async (url: unknown, init?: RequestInit) => {
            calls.push({ url: String(url), init: init ?? {} });
            return Response.json({});
          },
        },
      );
    const n = ridden ? 2 : 3;
    assert.deepEqual(await go("GET"), { status: 200, body: { upcoming: n } });
    assert.equal(calls.length, 0);
    assert.deepEqual(await go("DELETE"), { status: 200, body: { removed: n } });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, `${BASE}-delete`);
    assert.equal(calls[0]?.init.method, "PUT");
    assert.deepEqual(calls[0]?.init.headers, headers);
    const days = ridden ? ["03", "05"] : ["02", "03", "05"];
    assert.deepEqual(
      JSON.parse(String(calls[0]?.init.body)),
      days.map((d) => ({ external_id: `btc-2027-01-${d}` })),
    );
    assert.equal(puts, 0);
    assert.deepEqual(await go("PATCH"), {
      status: 405,
      body: { error: "Not allowed." },
    });
    assert.deepEqual(await go("DELETE", ""), {
      status: 401,
      body: { error: "Sign in required." },
    });
  }
});

test("2455-S2 the worker and the Vercel file read settings like records do", async () => {
  const { readFileSync } = await import("node:fs");
  const w = readFileSync(
    new URL("../../cloud/cloudflare/worker.ts", import.meta.url),
    "utf8",
  );
  const part = w.slice(
    w.indexOf('"/api/intervals-calendar"'),
    w.indexOf('"/api/records-settings"'),
  );
  assert.ok(part.includes("settings: neonRideSettingsDb(databaseUrl)"));
  assert.ok(!part.includes("neonSettingsDb("));
  const v = readFileSync(
    new URL("../intervals-calendar.ts", import.meta.url),
    "utf8",
  );
  assert.ok(v.includes("settings: neonRideSettingsDb(databaseUrl)"));
  assert.ok(!v.includes("neonSettingsDb"));
});

type Mark = unknown[];
const sentWorld = (
  fetchImpl: () => Promise<Response>,
  markSent?: (...a: unknown[]) => Promise<void>,
) => {
  const marks: Mark[] = [];
  const fetches: string[] = [];
  const send = (
    put: { date: string; name: string; text: string }[],
    remove: string[],
    settings: Record<string, { value: unknown; at: number }> = ON,
  ) =>
    sendPlanChange(
      {
        settings: { allSettings: async () => settings },
        crypto,
        fetch: async (url: unknown) => {
          fetches.push(String(url));
          return fetchImpl();
        },
        now: NOW,
        userId: "u1",
        plans: {
          markSent:
            markSent ??
            (async (...a: unknown[]) => {
              marks.push(a);
            }),
        },
      },
      { put, remove },
    );
  return { marks, fetches, send };
};
const sendDays = [
  { date: "2027-01-05", name: "Easy", text: "-30m 60%" },
  { date: "2027-01-06", name: "Bad", text: "not a workout" },
  { date: "2027-01-01", name: "Past", text: "-30m 60%" },
];
const pastOnly = sendDays.slice(2);

test("2476-S2 sendPlanChange marks the days it sent with whether intervals.icu took them", async () => {
  const good = sentWorld(async () => Response.json([]));
  assert.equal(await good.send(sendDays, ["2027-01-07"]), undefined);
  assert.equal(good.fetches.length, 2);
  assert.deepEqual(good.marks, [["u1", ["2027-01-05"], { ok: true, at: NOW }]]);
  const bad = [
    sentWorld(async () => new Response(SECRET, { status: 500 })),
    sentWorld(async () => {
      throw new Error(SECRET);
    }),
  ];
  for (const w of bad) {
    assert.equal(await w.send(sendDays, ["2027-01-07"]), undefined);
    assert.equal(w.fetches.length, 2);
    assert.deepEqual(w.marks, [["u1", ["2027-01-05"], { ok: false, at: NOW }]]);
    assert.ok(!JSON.stringify(w.marks).includes(SECRET));
    assert.ok(!JSON.stringify(w.marks).includes("i123"));
  }
  const rej = sentWorld(
    async () => Response.json([]),
    async () => {
      throw new Error("x");
    },
  );
  assert.equal(await rej.send(sendDays, ["2027-01-07"]), undefined);
  assert.equal(rej.fetches.length, 2);
  const a = sentWorld(async () => Response.json([]));
  await a.send([], ["2027-01-07"]);
  const b = sentWorld(async () => Response.json([]));
  await b.send(sendDays, [], { intervals: conn });
  const c = sentWorld(async () => Response.json([]));
  await c.send(pastOnly, []);
  assert.deepEqual([a.marks, b.marks, c.marks], [[], [], []]);

  const marks: Mark[] = [];
  const w = setupMarked({
    markSent: async (...m: unknown[]) => {
      marks.push(m);
    },
  });
  await w.run("add_plan", {
    name: "Base block",
    days: [
      {
        date: "2027-01-06",
        name: "Long HR",
        text: "Steady\n-20m 140bpm\n-45m Z2 HR",
      },
      { date: "2027-01-07", workoutId: "w1" },
    ],
  });
  await Promise.all(w.laters);
  assert.deepEqual(marks, [
    ["u1", ["2027-01-06", "2027-01-07"], { ok: true, at: TNOW }],
  ]);
  marks.length = 0;
  await w.run("change_plan_day", {
    date: "2027-01-05",
    newDate: "2027-01-08",
    workoutId: "w1",
  });
  await Promise.all(w.laters);
  assert.deepEqual(marks, [["u1", ["2027-01-08"], { ok: true, at: TNOW }]]);
  const worker = readFileSync(
    new URL("../../cloud/cloudflare/worker.ts", import.meta.url),
    "utf8",
  );
  const part = worker.slice(
    worker.indexOf("const intervalsSend = {"),
    worker.indexOf("return handleMcp("),
  );
  assert.ok(part.includes("plans: neonPlanRecordsDb(databaseUrl)"));
});

test("2476-S4 both plans answers carry the result of the send", async () => {
  const cases: [() => Promise<Response>, { ok: boolean; at: number }][] = [
    [async () => Response.json([]), { ok: true, at: NOW }],
    [async () => new Response(SECRET, { status: 500 }), { ok: false, at: NOW }],
  ];
  for (const [fetchImpl, sent] of cases) {
    const pg = new PGlite();
    const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      let text = strings[0] ?? "";
      for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
      return (await pg.query<Record<string, unknown>>(text, values)).rows;
    };
    const db = planDb.neonPlanRecordsDb("postgres://none", sql);
    const laters: Promise<unknown>[] = [];
    const deps = {
      auth: { verify: async () => ({ userId: "u1" }) },
      db,
      rides: { listRange: async () => [] },
      settings: { allSettings: async () => ON },
      crypto,
      fetch: async () => fetchImpl(),
      later: (p: Promise<unknown>) => {
        laters.push(p);
      },
    };
    const put = await handlePlanRecords(
      {
        method: "PUT",
        authorization: "Bearer t",
        query: {},
        body: {
          date: "2027-01-05",
          name: "Easy",
          text: "-30m 60%",
          load: 50,
          at: NOW - 1000,
        },
        now: NOW,
      },
      deps,
    );
    assert.deepEqual(put, { status: 200, body: { ok: true } });
    await Promise.all(laters);
    const get = await handlePlanRecords(
      {
        method: "GET",
        authorization: "Bearer t",
        query: {},
        body: null,
        now: NOW,
      },
      deps,
    );
    assert.deepEqual(get, {
      status: 200,
      body: {
        plans: [
          {
            date: "2027-01-05",
            name: "Easy",
            text: "-30m 60%",
            load: 50,
            at: NOW - 1000,
            createdWith: null,
            planName: null,
            sent,
          },
        ],
      },
    });
    const cal = await handleCalendarRange(
      {
        method: "GET",
        authorization: "Bearer t",
        query: { from: "2027-01-01", to: "2027-01-31", tz: "0" },
        now: NOW,
      },
      {
        auth: deps.auth,
        rides: {
          listRange: async () => [],
          listRecords: async () => [],
          getRecord: async () => null,
          putRecord: async () => undefined,
        },
        plans: db,
      },
    );
    const body: unknown = cal.body;
    assert.deepEqual(
      typeof body === "object" && body !== null && "plans" in body
        ? body.plans
        : null,
      [
        {
          date: "2027-01-05",
          name: "Easy",
          text: "-30m 60%",
          load: 50,
          createdWith: null,
          planName: null,
          fulfilledBy: null,
          sent,
        },
      ],
    );
    assert.ok(!JSON.stringify([get, cal]).includes(SECRET));
  }
});
const setupMarked = (
  opts: {
    settings?: () => Promise<Record<string, { value: unknown; at: number }>>;
    ridden?: boolean;
    made?: boolean;
    addMade?: string[];
    fetchImpl?: () => Promise<Response>;
    noCrypto?: boolean;
    markSent?: (...a: unknown[]) => Promise<void>;
  } = {},
) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const laters: Promise<unknown>[] = [];
  const made = opts.made ?? true;
  const plans = {
    takeChanges: async () => true,
    addMade: async (_u: string, rows: { date: string }[]) =>
      opts.addMade ?? rows.map((r) => r.date),
    changeMade: async () => made,
    removeMade: async () => made,
  };
  const existing = {
    list: async () => [
      {
        date: "2027-01-04",
        name: "Today",
        text: "-40m 70%",
        load: null,
        at: 1,
      },
      {
        date: "2027-01-05",
        name: "Easy",
        text: "Easy\n-1h 60%",
        load: null,
        at: 1,
      },
    ],
  };
  const workouts = {
    list: async () => [
      { id: "w1", name: "Tempo", text: "Tempo\n-20m 85%", at: 1 },
    ],
  };
  const rides = {
    listRange: async () =>
      opts.ridden
        ? [
            {
              id: "r",
              startedAt: Date.parse("2027-01-04T07:00:00Z"),
              durationSeconds: 1,
              load: null,
              source: "x",
              name: "r",
              version: 1,
              deleted: false,
              pointer: "p",
            },
          ]
        : [],
  };
  const tool = {
    allSettings: async () => ({
      aiToolsAdd: st(true),
      ftp: st(200),
      thresholdHeartRate: st(175),
    }),
  };
  const intervals = {
    crypto: opts.noCrypto ? undefined : crypto,
    settings: { allSettings: opts.settings ?? (async () => ON) },
    fetch: async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return opts.fetchImpl ? opts.fetchImpl() : Response.json([]);
    },
    later: (p: Promise<unknown>) => {
      laters.push(p);
    },
    ...(opts.markSent ? { plans: { markSent: opts.markSent } } : {}),
  };
  const tools = [
    ...planAddTools(
      plans,
      existing,
      workouts,
      rides,
      tool,
      { get: async () => ({ name: "AI", removed: false }) },
      () => TNOW,
      intervals,
    ),
    ...planEditTools(
      plans,
      existing,
      workouts,
      rides,
      tool,
      () => TNOW,
      intervals,
    ),
  ];
  const run = async (name: string, args: Record<string, unknown>) => {
    const r = await handleMcp(
      new Request("https://btc.example/api/mcp", {
        method: "POST",
        headers: { authorization: "Bearer t" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
      { verify: async () => ({ userId: "u1", clientId: "c1" }), tools },
    );
    const j: unknown = await r.json();
    const result =
      typeof j === "object" && j !== null && "result" in j ? j.result : null;
    return { out: sc(result), text: JSON.stringify(result) };
  };
  return { calls, laters, run };
};
