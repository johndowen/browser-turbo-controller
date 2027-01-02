import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { neonRideSettingsDb, neonSettingRecordsDb } from "./db.js";
import { sendPlanChange } from "./intervalsCalendar.js";
import { handlePlanRecords } from "./planRecords.js";
import { handleSettingRecords } from "./settingRecords.js";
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
