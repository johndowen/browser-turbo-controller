import assert from "node:assert/strict";
import { test } from "node:test";
import { SECRET_KEYS, SETTING_KEYS } from "./settings.js";
import { tokenCrypto } from "./tokenCrypto.js";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "SELECT", rowCount: 0 });

const mod = await import("./intervalsCalendar.js").catch(() => undefined);
const vercelFn = (
  await import("../intervals-calendar.js").catch(() => undefined)
)?.default;
const worker = (await import("../../cloud/cloudflare/worker.js")).default;

const crypto = tokenCrypto(`1:${Buffer.alloc(32, 7).toString("base64")}`);
const NOW = Date.parse("2027-01-02T10:00:00Z");
const SECRET = "k3y-never-shown";
const st = (value: unknown) => ({ value, at: 1 });
const conn = st(
  crypto.encrypt(JSON.stringify({ athleteId: "i123", apiKey: SECRET })),
);

const setup = (opts: {
  settings?: Record<string, { value: unknown; at: number }>;
  ridden?: boolean;
  fetchImpl?: () => Promise<Response>;
  markSent?: () => Promise<void>;
}) => {
  const marks: unknown[][] = [];
  const calls: { url: string; init: RequestInit }[] = [];
  const writes: string[] = [];
  const deps = {
    auth: {
      verify: async (t: string) => (t === "t1" ? { userId: "u1" } : null),
    },
    crypto,
    settings: {
      allSettings: async () =>
        opts.settings ?? {
          intervalsCalendar: st(true),
          thresholdHeartRate: st(175),
          intervals: conn,
        },
      putSetting: async () => {
        writes.push("putSetting");
      },
    },
    plans: {
      list: async () => [
        {
          date: "2027-01-01",
          name: "Past",
          text: "-30m 60%",
          load: null,
          at: 1,
        },
        {
          date: "2027-01-05",
          name: "Long HR",
          text: "Steady\n-20m 140bpm\n-45m Z2 HR",
          load: null,
          at: 1,
        },
        {
          date: "2027-01-02",
          name: "Today",
          text: "-40m 70%",
          load: null,
          at: 1,
        },
        {
          date: "2027-01-03",
          name: "Sweet spot",
          text: "-10m ramp 50-75%\n\n3x\n-5m 90%\n-2m 50%",
          load: null,
          at: 1,
        },
      ],
      put: async () => {
        writes.push("put");
      },
      remove: async () => {
        writes.push("remove");
      },
      markSent: async (...a: unknown[]) => {
        marks.push(a);
        await opts.markSent?.();
      },
    },
    rides: {
      listRecords: async () => [],
      listRange: async (_u: string, from: number, to: number) => {
        const startedAt = Date.parse("2027-01-02T07:00:00Z");
        return opts.ridden !== false && startedAt >= from && startedAt < to
          ? [{ id: "r1", startedAt, deleted: false }]
          : [];
      },
    },
    fetch: async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return opts.fetchImpl
        ? opts.fetchImpl()
        : Response.json([{ id: 1 }, { id: 2 }]);
    },
  };
  return { deps, calls, writes, marks };
};
const signedIn: string | undefined = "Bearer t1";
const req = (over: Record<string, unknown> = {}) => ({
  method: "POST",
  authorization: signedIn,
  query: { tz: "0" },
  now: NOW,
  ...over,
});
const run = (r: unknown, d: unknown): Promise<unknown> => {
  assert.ok(mod, "intervalsCalendar.ts exists");
  return Reflect.apply(mod.handleIntervalsCalendar, undefined, [r, d]);
};

test("2447-S1 every planned day from today goes to intervals.icu in one request", async () => {
  const w = setup({});
  const out = await run(req(), w.deps);
  assert.deepEqual(out, { status: 200, body: { sent: 2 } });
  assert.equal(w.calls.length, 1);
  const c = w.calls[0];
  assert.equal(
    c?.url,
    "https://intervals.icu/api/v1/athlete/i123/events/bulk?upsert=true",
  );
  assert.equal(c?.init.method, "POST");
  assert.deepEqual(c?.init.headers, {
    Authorization: `Basic ${btoa(`API_KEY:${SECRET}`)}`,
    "Content-Type": "application/json",
  });
  assert.deepEqual(JSON.parse(String(c?.init.body)), [
    {
      category: "WORKOUT",
      start_date_local: "2027-01-03T00:00:00",
      type: "Ride",
      name: "Sweet spot",
      description: "- 10m ramp 50-75%\n\n3x\n- 5m 90%\n- 2m 50%",
      external_id: "btc-2027-01-03",
    },
    {
      category: "WORKOUT",
      start_date_local: "2027-01-05T00:00:00",
      type: "Ride",
      name: "Long HR",
      description: "- 20m 60%\n- 45m 65%",
      external_id: "btc-2027-01-05",
    },
  ]);
  assert.deepEqual(w.writes, []);
  assert.ok(!JSON.stringify(out).includes(SECRET));
  const free = setup({ ridden: false });
  const out2 = await run(req(), free.deps);
  assert.deepEqual(out2, { status: 200, body: { sent: 3 } });
  const ids = JSON.parse(String(free.calls[0]?.init.body)).map(
    (e: { external_id: string }) => e.external_id,
  );
  assert.deepEqual(ids, ["btc-2027-01-02", "btc-2027-01-03", "btc-2027-01-05"]);
});

test("2447-S2 off, not connected, signed out and a wrong method are refused before any call", async () => {
  const a = setup({ settings: { intervals: conn } });
  assert.deepEqual(await run(req(), a.deps), {
    status: 409,
    body: { error: "Sending to intervals.icu is off." },
  });
  const b = setup({ settings: { intervalsCalendar: st(true) } });
  assert.deepEqual(await run(req(), b.deps), {
    status: 409,
    body: { error: "Connect intervals.icu first." },
  });
  const c = setup({});
  assert.deepEqual(await run(req({ authorization: undefined }), c.deps), {
    status: 401,
    body: { error: "Sign in required." },
  });
  assert.deepEqual(await run(req({ method: "PATCH" }), c.deps), {
    status: 405,
    body: { error: "Not allowed." },
  });
  assert.equal(a.calls.length + b.calls.length + c.calls.length, 0);
});

test("2447-S3 an intervals.icu failure is told in words, leaks nothing and saves nothing", async () => {
  const a = setup({
    fetchImpl: async () => new Response(SECRET, { status: 401 }),
  });
  const o1 = await run(req(), a.deps);
  assert.deepEqual(o1, {
    status: 502,
    body: { error: "intervals.icu answered HTTP 401." },
  });
  const b = setup({
    fetchImpl: async () => {
      throw new Error(`fetch failed ${SECRET}`);
    },
  });
  const o2 = await run(req(), b.deps);
  assert.deepEqual(o2, {
    status: 502,
    body: { error: "intervals.icu could not be reached." },
  });
  assert.deepEqual([...a.writes, ...b.writes], []);
  assert.ok(!JSON.stringify([o1, o2]).includes(SECRET));
});

test("2447-S4 intervalsCalendar is a plain setting and the route is wired in both hosts", async () => {
  assert.ok(SETTING_KEYS.some((k) => k === "intervalsCalendar"));
  assert.ok(!SECRET_KEYS.includes("intervalsCalendar"));
  assert.ok(vercelFn, "api/intervals-calendar.ts has a default export");
  for (const [env, status, body] of [
    [{}, 503, { error: "Accounts are not set up." }],
    [
      {
        DATABASE_URL: "postgres://reader@localhost:1/btc",
        CLERK_SECRET_KEY: "x",
      },
      401,
      { error: "Sign in required." },
    ],
  ] as const) {
    const res = await Reflect.apply(worker.fetch, worker, [
      new Request("https://btc.example/api/intervals-calendar?tz=0", {
        method: "POST",
      }),
      { ...env, ASSETS: { fetch: async () => new Response("x") } },
    ]);
    assert.ok(res instanceof Response);
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), body);
    const saved = { ...process.env };
    delete process.env.DATABASE_URL;
    delete process.env.CLERK_SECRET_KEY;
    Object.assign(process.env, env);
    const out = { status: 0, body: undefined as unknown };
    const r = {
      status(s: number) {
        out.status = s;
        return this;
      },
      json(b: unknown) {
        out.body = b;
      },
    };
    assert.ok(vercelFn);
    await Reflect.apply(vercelFn, undefined, [
      { method: "POST", headers: {}, query: { tz: "0" } },
      r,
    ]);
    process.env = saved;
    assert.deepEqual(out, { status, body });
  }
});

test("2476-S3 the bulk send marks the days it sent with whether intervals.icu took them", async () => {
  const w = setup({});
  assert.deepEqual(await run(req(), w.deps), {
    status: 200,
    body: { sent: 2 },
  });
  assert.deepEqual(w.marks, [
    ["u1", ["2027-01-03", "2027-01-05"], { ok: true, at: NOW }],
  ]);
  const early = setup({ ridden: false });
  await run(req(), early.deps);
  assert.deepEqual(early.marks, [
    ["u1", ["2027-01-02", "2027-01-03", "2027-01-05"], { ok: true, at: NOW }],
  ]);
  const refused = setup({
    fetchImpl: async () => new Response(SECRET, { status: 401 }),
  });
  assert.deepEqual(await run(req(), refused.deps), {
    status: 502,
    body: { error: "intervals.icu answered HTTP 401." },
  });
  const down = setup({
    fetchImpl: async () => {
      throw new Error(SECRET);
    },
  });
  assert.deepEqual(await run(req(), down.deps), {
    status: 502,
    body: { error: "intervals.icu could not be reached." },
  });
  const failed = [["u1", ["2027-01-03", "2027-01-05"], { ok: false, at: NOW }]];
  assert.deepEqual(refused.marks, failed);
  assert.deepEqual(down.marks, failed);
  const rej = setup({
    markSent: async () => {
      throw new Error("x");
    },
  });
  assert.deepEqual(await run(req(), rej.deps), {
    status: 200,
    body: { sent: 2 },
  });
  const get = setup({});
  await run(req({ method: "GET" }), get.deps);
  await run(req({ method: "DELETE" }), get.deps);
  const off = setup({ settings: { intervals: conn } });
  await run(req(), off.deps);
  assert.deepEqual([get.marks, off.marks], [[], []]);
});
