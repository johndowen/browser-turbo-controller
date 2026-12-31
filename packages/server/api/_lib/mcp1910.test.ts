import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { DailyFitnessRow } from "./dailyFitness.js";
import type { McpTool } from "./mcp.js";
import type { PlanRecordRow } from "./planRecords.js";
import type { SettingsDb } from "./settings.js";

type Settings = Awaited<ReturnType<SettingsDb["allSettings"]>>;

const mcp = await import("./mcp.js").catch(() => undefined);
const rides = await import("./mcpRides.js").catch(() => undefined);
const streams = await import("./mcpStreams.js").catch(() => undefined);
const fitness = await import("./mcpFitness.js").catch(() => undefined);
const profile = await import("./mcpProfile.js").catch(() => undefined);
const season = await import("./mcpSeason.js").catch(() => undefined);
const evidence = await import("./mcpEvidence.js").catch(() => undefined);
const balance = await import("./mcpBalance.js").catch(() => undefined);
const forecast = await import("./mcpForecast.js").catch(() => undefined);
const workouts = await import("./mcpWorkouts.js").catch(() => undefined);
const coaching = await import("./mcpCoaching.js").catch(() => undefined);
const aiTools = await import("./aiTools.js").catch(() => undefined);
const dbMod = await import("./db.js").catch(() => undefined);
const auth = await import("./auth.js").catch(() => undefined);
const worker = await import("../../cloud/cloudflare/worker.js").catch(
  () => undefined,
);
const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const url = "https://btc.example/api/mcp";
const meta =
  'Bearer resource_metadata="https://btc.example/.well-known/oauth-protected-resource/api/mcp"';

const post = (body: string, token?: string) =>
  new Request(url, {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
  });

test("1910-S1 a missing or bad token gets 401 with the resource metadata", async () => {
  const calls: string[] = [];
  const verify = async (t: string) => {
    calls.push(t);
    return null;
  };
  const a = await mcp?.handleMcp(post("{}"), { verify });
  assert.equal(a?.status, 401);
  assert.equal(a?.headers.get("WWW-Authenticate"), meta);
  const b = await mcp?.handleMcp(post("{}", "bad"), { verify });
  assert.equal(b?.status, 401);
  assert.equal(b?.headers.get("WWW-Authenticate"), meta);
  assert.deepEqual(calls, ["bad"]);
});

test("1910-S2 a signed-in AI tool talks the MCP protocol", async () => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const ask = async (body: string) => {
    const r = await mcp?.handleMcp(post(body, "good"), { verify });
    return {
      status: r?.status,
      text: await r?.text(),
      type: r?.headers.get("content-type"),
    };
  };
  const init = (v: string) =>
    `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"${v}","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}`;
  const want = {
    jsonrpc: "2.0",
    id: 1,
    result: {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "btc", version: "1.0.0" },
    },
  };
  for (const v of ["2025-06-18", "2025-11-25"]) {
    const r = await ask(init(v));
    assert.equal(r.status, 200);
    assert.equal(r.type, "application/json");
    assert.deepEqual(JSON.parse(r.text ?? ""), want);
  }
  const cases: [string, unknown][] = [
    [
      '{"jsonrpc":"2.0","id":2,"method":"tools/list"}',
      { jsonrpc: "2.0", id: 2, result: { tools: [] } },
    ],
    [
      '{"jsonrpc":"2.0","id":4,"method":"ping"}',
      { jsonrpc: "2.0", id: 4, result: {} },
    ],
    [
      '{"jsonrpc":"2.0","id":3,"method":"resources/list"}',
      {
        jsonrpc: "2.0",
        id: 3,
        error: { code: -32601, message: "Method not found" },
      },
    ],
  ];
  for (const [body, out] of cases) {
    const r = await ask(body);
    assert.equal(r.status, 200);
    assert.equal(r.type, "application/json");
    assert.deepEqual(JSON.parse(r.text ?? ""), out);
  }
  const n = await ask('{"jsonrpc":"2.0","method":"notifications/initialized"}');
  assert.equal(n.status, 202);
  assert.equal(n.text, "");
  const g = await mcp?.handleMcp(
    new Request(url, { headers: { authorization: "Bearer good" } }),
    { verify },
  );
  assert.equal(g?.status, 405);
});

test("1910-S3 the Worker serves the protected-resource metadata", async () => {
  const env = {
    CLERK_FRONTEND_API: "https://clerk.example",
    ASSETS: { fetch: async () => new Response("no", { status: 404 }) },
  };
  for (const p of [
    "/.well-known/oauth-protected-resource/api/mcp",
    "/.well-known/oauth-protected-resource",
  ]) {
    const r = await worker?.default.fetch(
      new Request(`https://btc.example${p}`),
      env,
    );
    assert.equal(r?.status, 200);
    assert.deepEqual(await r?.json(), {
      resource: "https://btc.example/api/mcp",
      authorization_servers: ["https://clerk.example"],
      bearer_methods_supported: ["header"],
    });
  }
  const toml = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/wrangler.toml"),
    "utf8",
  );
  assert.match(
    toml,
    /run_worker_first = \[[^\]]*"\/\.well-known\/\*"[^\]]*"\/api\/\*"|run_worker_first = \[[^\]]*"\/api\/\*"[^\]]*"\/\.well-known\/\*"/,
  );
  assert.match(
    toml,
    /CLERK_FRONTEND_API = "https:\/\/awake-tapir-9381\.clerk\.accounts\.dev"/,
  );
});

test("1910-S4 the owner rule is written down and ledgered", () => {
  const line =
    "- **A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added.**";
  const claude = readFileSync(join(repo, "CLAUDE.md"), "utf8");
  assert.ok(claude.split("\n").some((l) => l.startsWith(line)));
  const rules = readFileSync(join(repo, "docs/owner-rules.md"), "utf8");
  assert.match(rules, /\| A Rider's AI tool reaches btc only through/);
  const g = JSON.parse(
    readFileSync(join(repo, "scripts/checks/guardrails.json"), "utf8"),
  );
  const list = Array.isArray(g) ? g : (g.guardrails ?? g.rules ?? []);
  assert.ok(
    list.some(
      (e: { check?: string; incident?: string }) =>
        e.check === "unit-tests" &&
        e.incident?.includes("#1273") &&
        e.incident.includes("mcp1910.test.ts"),
    ),
  );
});

const oauth = (r: { subject: string; revoked: boolean; expired: boolean }) =>
  auth?.clerkOAuthAuth?.("sk", async () => r);

test("1920-S1 the OAuth check accepts a live grant and refuses revoked, expired or rejected ones", async () => {
  const live = { subject: "u1", revoked: false, expired: false };
  assert.deepEqual(await oauth(live)?.verify("t"), { userId: "u1" });
  assert.equal(await oauth({ ...live, revoked: true })?.verify("t"), null);
  assert.equal(await oauth({ ...live, expired: true })?.verify("t"), null);
  const failing = auth?.clerkOAuthAuth?.("sk", async () => {
    throw new Error("no");
  });
  assert.equal(await failing?.verify("t"), null);
});

test("1920-S2 /api/mcp is a shared route answering 503 when accounts are not set up", async () => {
  const r = await worker?.default.fetch(
    new Request(url, { method: "POST", body: "{}" }),
    {
      CLERK_SECRET_KEY: "sk",
      ASSETS: { fetch: async () => new Response("", { status: 404 }) },
    },
  );
  assert.equal(r?.status, 503);
  assert.deepEqual(await r?.json(), { error: "Accounts are not set up." });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  );
  assert.ok(src.includes('"/api/mcp":'));
  assert.ok(src.includes("clerkOAuthAuth("));
  assert.ok(!src.includes("clerkAuth(env.CLERK_SECRET_KEY)"));
});

test("1920-S3 the metadata answers GET only and 503 without the Clerk Frontend API", async () => {
  const path = "https://btc.example/.well-known/oauth-protected-resource";
  const assets = { fetch: async () => new Response("", { status: 404 }) };
  const a = await worker?.default.fetch(new Request(path), { ASSETS: assets });
  assert.equal(a?.status, 503);
  assert.deepEqual(await a?.json(), { error: "Accounts are not set up." });
  const b = await worker?.default.fetch(
    new Request(path, { method: "POST", body: "{}" }),
    { ASSETS: assets, CLERK_FRONTEND_API: "https://clerk.example" },
  );
  assert.equal(b?.status, 405);
});

test("1920-S4 a body that is not a JSON-RPC 2.0 request gets Invalid Request", async () => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const bad = async (body: string) => {
    const r = await mcp?.handleMcp(post(body, "good"), { verify });
    return { status: r?.status, body: await r?.json() };
  };
  const invalid = {
    status: 400,
    body: {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid Request" },
    },
  };
  assert.deepEqual(await bad("{}"), invalid);
  assert.deepEqual(await bad("[]"), invalid);
  assert.deepEqual(await bad("not json"), {
    status: 400,
    body: {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    },
  });
});

type Rec = ReturnType<typeof rec>;
type Store = import("./mcpRides.js").McpRideReads;
const rec = (
  id: string,
  startedAt: number,
  extra: Record<string, unknown> = {},
) => ({
  id,
  startedAt,
  durationSeconds: 60,
  load: 1,
  source: "s",
  name: id,
  summary: null as unknown,
  version: 1,
  deleted: false,
  pointer: "p",
  ...extra,
});
const world = (data: Record<string, Rec[]>, fail = false) => {
  const users: string[] = [];
  const writes: unknown[] = [];
  const calls: unknown[][] = [];
  const store = {
    listRange: async (u: string, from: number, to: number) => {
      users.push(u);
      calls.push([u, from, to]);
      if (fail) throw new Error("SECRET-db");
      return (data[u] ?? [])
        .filter((r) => r.startedAt >= from && r.startedAt < to)
        .sort((a, b) => a.startedAt - b.startedAt);
    },
    getRecord: async (u: string, id: string) => {
      users.push(u);
      if (fail) throw new Error("SECRET-db");
      return data[u]?.find((r) => r.id === id) ?? null;
    },
    putRecord: async (u: string, r: unknown) => {
      users.push(u);
      writes.push(r);
    },
  };
  return { store, users, writes, calls };
};
const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
const rpc = async (
  store: Store,
  id: number,
  method: string,
  params?: unknown,
) => {
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    { verify, tools: rides?.rideTools(store) },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};
const call = (store: Store, id: number, name: string, args: unknown) =>
  rpc(store, id, "tools/call", { name, arguments: args });
const base = () => ({
  u1: [
    rec("r1", Date.UTC(2026, 11, 1, 8), {
      name: "Morning spin",
      durationSeconds: 3600,
      load: 60,
      summary: null,
    }),
    rec("r2", Date.UTC(2026, 11, 2, 8), { deleted: true }),
    rec("r3", Date.UTC(2026, 11, 3, 18), {
      name: "Hill loop",
      durationSeconds: 5400,
      load: 95,
      summary: {
        name: "Hill loop",
        outdoor: true,
        averagePower: 182,
        averageHeartRate: 141,
        distanceMeters: 42100,
        powerGraph: [
          { percentOfFtp: 72, zone: 2, extra: "x" },
          { percentOfFtp: 105, zone: 4 },
        ],
      },
    }),
  ],
  u2: [rec("r9", Date.UTC(2026, 11, 2, 9))],
});
const BAD =
  "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.";

test("2277-S1 an AI tool lists the Rider's Rides by date, 50 at a time", async () => {
  const w = world(base());
  const list = await rpc(w.store, 2, "tools/list");
  assert.deepEqual(
    list.body.result.tools.map((t: { name: string }) => t.name),
    ["list_rides", "get_ride_summary"],
  );
  assert.equal(
    list.body.result.tools[0].inputSchema.required.join(),
    "from,to",
  );
  const got = await call(w.store, 5, "list_rides", {
    from: "2026-12-01",
    to: "2026-12-03",
  });
  const sc = {
    rides: [
      {
        id: "r1",
        name: "Morning spin",
        startedAt: "2026-12-01T08:00:00.000Z",
        durationSeconds: 3600,
        load: 60,
        outdoor: false,
        distanceMeters: null,
        averageSpeedKmPerHour: null,
        caloriesKcalEstimate: null,
        climbMeters: null,
      },
      {
        id: "r3",
        name: "Hill loop",
        startedAt: "2026-12-03T18:00:00.000Z",
        durationSeconds: 5400,
        load: 95,
        outdoor: true,
        distanceMeters: 42100,
        averageSpeedKmPerHour: 28.1,
        caloriesKcalEstimate: 1068,
        climbMeters: null,
      },
    ],
    next: null,
  };
  assert.deepEqual(got.body.result.structuredContent, sc);
  assert.deepEqual(got.body.result.content, [
    { type: "text", text: JSON.stringify(sc) },
  ]);
  assert.deepEqual(w.calls, [
    ["u1", Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 4)],
  ]);
  assert.deepEqual([...new Set(w.users)], ["u1"]);
  assert.deepEqual(w.writes, []);
  const many = world({
    u1: Array.from({ length: 51 }, (_, i) =>
      rec(
        `p${String(i).padStart(2, "0")}`,
        Date.UTC(2026, 10, 1, 8) + i * 1000,
      ),
    ),
  });
  const a = { from: "2026-11-01", to: "2026-11-01" };
  const p1 = (await call(many.store, 5, "list_rides", a)).body.result
    .structuredContent;
  assert.equal(p1.rides.length, 50);
  assert.equal(p1.rides[49].id, "p49");
  assert.equal(p1.next, "50");
  const p2 = (await call(many.store, 5, "list_rides", { ...a, cursor: "50" }))
    .body.result.structuredContent;
  assert.deepEqual(
    p2.rides.map((r: { id: string }) => r.id),
    ["p50"],
  );
  assert.equal(p2.next, null);
  const bad = await call(w.store, 5, "list_rides", {
    from: "2026-12-05",
    to: "2026-12-01",
  });
  assert.deepEqual(bad.body.result, {
    content: [{ type: "text", text: BAD }],
    isError: true,
  });
  const nope = await call(w.store, 6, "nope", {});
  assert.deepEqual(nope.body, {
    jsonrpc: "2.0",
    id: 6,
    error: { code: -32602, message: "Unknown tool" },
  });
});

test("2277-S2 an AI tool reads one Ride's summary and no other Rider's", async () => {
  const w = world(base());
  const r3 = await call(w.store, 5, "get_ride_summary", { id: "r3" });
  assert.deepEqual(r3.body.result.structuredContent, {
    id: "r3",
    name: "Hill loop",
    startedAt: "2026-12-03T18:00:00.000Z",
    durationSeconds: 5400,
    load: 95,
    outdoor: true,
    averagePower: 182,
    averageHeartRate: 141,
    distanceMeters: 42100,
    averageSpeedKmPerHour: 28.1,
    caloriesKcalEstimate: 1068,
    climbMeters: null,
    powerGraph: [
      { percentOfFtp: 72, zone: 2 },
      { percentOfFtp: 105, zone: 4 },
    ],
  });
  const r1 = await call(w.store, 5, "get_ride_summary", { id: "r1" });
  assert.deepEqual(r1.body.result.structuredContent, {
    id: "r1",
    name: "Morning spin",
    startedAt: "2026-12-01T08:00:00.000Z",
    durationSeconds: 3600,
    load: 60,
    outdoor: false,
    averagePower: null,
    averageHeartRate: null,
    distanceMeters: null,
    averageSpeedKmPerHour: null,
    caloriesKcalEstimate: null,
    climbMeters: null,
    powerGraph: [],
  });
  for (const id of ["r2", "r9", "../x"]) {
    const x = await call(w.store, 5, "get_ride_summary", { id });
    assert.deepEqual(x.body.result, {
      content: [{ type: "text", text: "No Ride with that id." }],
      isError: true,
    });
  }
  assert.deepEqual([...new Set(w.users)], ["u1"]);
});

test("2277-S3 no answer holds a secret, nothing is written and a failure logs nothing", async () => {
  const data = base();
  data.u1[0] = {
    ...rec("r1", Date.UTC(2026, 11, 1, 8)),
    pointer: "SECRET-pointer",
    source: "SECRET-source",
    summary: {
      token: "SECRET-token",
      deviceId: "SECRET-device",
      key: "SECRET-key",
      route: "SECRET-route",
      positions: "SECRET-positions",
      home: "SECRET-home",
    },
  };
  const w = world(data);
  const names = (await rpc(w.store, 2, "tools/list")).body.result.tools.map(
    (t: { name: string }) => t.name,
  );
  assert.deepEqual(names, ["list_rides", "get_ride_summary"]);
  const texts = [
    (
      await call(w.store, 3, "list_rides", {
        from: "2026-12-01",
        to: "2026-12-31",
      })
    ).text,
    (await call(w.store, 4, "get_ride_summary", { id: "r1" })).text,
  ];
  assert.ok(texts.every((t) => !t.includes("SECRET")));
  assert.deepEqual(w.writes, []);
  const broken = world(base(), true);
  const logged: unknown[] = [];
  const savedLog = console.log;
  const savedWarn = console.warn;
  const savedError = console.error;
  console.log =
    console.warn =
    console.error =
      (...a: unknown[]) => void logged.push(a);
  try {
    const a = await call(broken.store, 7, "list_rides", {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    const b = await call(broken.store, 8, "get_ride_summary", { id: "r1" });
    for (const [x, id] of [
      [a, 7],
      [b, 8],
    ] as const) {
      assert.equal(x.status, 200);
      assert.deepEqual(x.body, {
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: "Internal error" },
      });
    }
  } finally {
    console.log = savedLog;
    console.warn = savedWarn;
    console.error = savedError;
  }
  assert.deepEqual(logged, []);
});

test("2277-S4 the route, the owner rule, the ledger and What's new say it", () => {
  const read = (p: string) => readFileSync(join(repo, p), "utf8");
  assert.ok(
    read("packages/server/cloud/cloudflare/worker.ts")
      .replace(/\s+/g, "")
      .replace(/,\)/g, ")")
      .includes(
        "rideTools(neonRideRecordsDb(databaseUrl),neonRideResultsDb(databaseUrl))",
      ),
  );
  const line = read("CLAUDE.md")
    .split("\n")
    .find((l) =>
      l.startsWith(
        "- **A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added.**",
      ),
    );
  assert.ok(
    line?.includes(
      "It never returns a connection token, device id, key, route, position or home area, and error reports carry no query or answer. Its answers go only to the Rider's own signed-in AI tool.",
    ),
  );
  const ledger = JSON.parse(read("scripts/checks/guardrails.json"));
  const text = JSON.stringify(ledger);
  assert.ok(text.includes("#1273") && /#1273[^"]*2277-S3/.test(text));
  assert.ok(
    read("packages/web/src/whatsNew.ts").includes(
      'id: "ai-tool-reads-rides",\n    date: "2026-12-30",\n    kind: "feature",\n    text: "An AI tool connected to your btc account can now list your Rides by date and read each Ride\'s summary.",',
    ),
  );
});

type RideResult = import("./rideResults.js").RideResult;
type Sample = RideResult["samples"][number];
const smp = (
  second: number,
  power: number | null,
  heartRate: number | null,
  cadence: number | null,
): Sample => ({
  second,
  power,
  heartRate,
  cadence,
  speed: 8,
  distance: 8 * second,
});
const five = [
  smp(0, 100, 120, 80),
  smp(1, 110, null, 82),
  smp(2, null, 124, null),
  smp(3, 131, 126, 90),
  smp(4, 140, 128, 91),
];
const resultsOf = (samples: Sample[], users: string[], fail = false) => ({
  getResult: async (u: string, id: string) => {
    users.push(u);
    if (fail) throw new Error("SECRET-db");
    if (u !== "u1" || id !== "r3") return null;
    return {
      id,
      startedAt: 0,
      outdoor: false,
      hasPower: true,
      bests: [],
      samples,
      powerBands: {},
      heartRateBands: {},
      lines: ["SECRET-line"],
    } satisfies RideResult;
  },
});
const taken: unknown[][] = [];
let allowReads = true;
const daily = {
  takeReads: async (...a: [string, string, number, number]) => {
    taken.push(a);
    return allowReads;
  },
} satisfies import("./mcpStreams.js").McpDailyReads;
const streamCall = async (
  w: ReturnType<typeof world>,
  results: ReturnType<typeof resultsOf>,
  id: number,
  method: string,
  params?: unknown,
) => {
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools: [
        ...(rides?.rideTools(w.store) ?? []),
        ...(streams?.streamTools(results, w.store, daily, () =>
          Date.parse("2027-01-06T10:00:00.000Z"),
        ) ?? []),
      ],
    },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};
const stream = (
  w: ReturnType<typeof world>,
  results: ReturnType<typeof resultsOf>,
  args: unknown,
  id = 5,
) =>
  streamCall(w, results, id, "tools/call", {
    name: "get_ride_stream",
    arguments: args,
  });

test("2279-S1 an AI tool reads one Ride's power, heart rate and cadence by the second or a step", async () => {
  const w = world(base());
  const users: string[] = [];
  const results = resultsOf(five, users);
  const one = await stream(w, results, { id: "r3" });
  assert.deepEqual(one.body.result?.structuredContent, {
    id: "r3",
    step: 1,
    second: [0, 1, 2, 3, 4],
    power: [100, 110, null, 131, 140],
    heartRate: [120, null, 124, 126, 128],
    cadence: [80, 82, null, 90, 91],
  });
  const two = await stream(w, results, { id: "r3", step: 2 });
  assert.deepEqual(two.body.result?.structuredContent, {
    id: "r3",
    step: 2,
    second: [0, 2, 4],
    power: [105, 131, 140],
    heartRate: [120, 125, 128],
    cadence: [81, 90, 91],
  });
  for (const t of [one.text, two.text])
    for (const s of ["SECRET", "speed", "distance"]) assert.ok(!t.includes(s));
  assert.deepEqual([...new Set(users)], ["u1"]);
  assert.deepEqual([...new Set(w.users)], ["u1"]);
  const bad = await stream(w, resultsOf(five, [], true), { id: "r3" }, 9);
  assert.equal(bad.status, 200);
  assert.deepEqual(bad.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
});

test("2382-S1 a Ride read takes one of the day's 100 reads, and a refused request takes none", async () => {
  taken.length = 0;
  allowReads = true;
  const w = world(base());
  const results = resultsOf(five, []);
  const one = await stream(w, results, { id: "r3" });
  assert.deepEqual(one.body.result?.structuredContent?.second, [0, 1, 2, 3, 4]);
  assert.deepEqual(one.body.result?.structuredContent?.power, [
    100,
    110,
    null,
    131,
    140,
  ]);
  assert.deepEqual(taken, [["u1", "2027-01-06", 1, 100]]);
  const a = await stream(w, results, { id: "r9" });
  const b = await stream(w, results, { id: "r3", step: 0 });
  assert.equal(a.body.result?.content?.[0]?.text, "No Ride with that id.");
  assert.equal(
    b.body.result?.content?.[0]?.text,
    "step must be a whole number of seconds from 1 to 60.",
  );
  assert.equal(taken.length, 1);
});

test("2382-S2 a Ride read over the day's limit is refused before its data is read", async () => {
  allowReads = false;
  try {
    const users: string[] = [];
    const w = world(base());
    const r = await stream(w, resultsOf(five, users), { id: "r3" });
    assert.deepEqual(r.body.result, {
      content: [
        {
          type: "text",
          text: "Today's 100 Rides in full detail are used up. Reading a Ride in full detail starts again at 00:00 UTC.",
        },
      ],
      isError: true,
    });
    assert.deepEqual(users, []);
  } finally {
    allowReads = true;
  }
});

test("2382-S3 takeReads counts a Rider's detailed reads a day apart from calendar changes", async () => {
  const pg = new PGlite();
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const d = dbMod?.neonAiDailyDb?.("postgres://none", sql) as
    | { takeReads?: (...a: unknown[]) => Promise<boolean> }
    | undefined;
  const got: (boolean | undefined)[] = [];
  for (let i = 0; i < 101; i++)
    got.push(await d?.takeReads?.("u1", "2027-01-06", 1, 100));
  assert.deepEqual(got, [...new Array(100).fill(true), false]);
  assert.equal(await d?.takeReads?.("u1", "2027-01-07", 1, 100), true);
  assert.equal(await d?.takeReads?.("u2", "2027-01-06", 1, 100), true);
  const p = dbMod?.neonAiPlansDb?.("postgres://none", sql) as
    | { takeChanges?: (...a: unknown[]) => Promise<boolean> }
    | undefined;
  assert.equal(await p?.takeChanges?.("u1", "2027-01-06", 84, 100), true);
  const rows = await pg.query(
    "select kind, count from rider_ai_daily where user_id = 'u1' and day = '2027-01-06' order by kind",
  );
  assert.deepEqual(rows.rows, [
    { kind: "calendar", count: 84 },
    { kind: "ride_detail", count: 100 },
  ]);
});

test("2279-S2 an unknown Ride, a bad step and too many seconds are refused in words", async () => {
  const w = world(base());
  const err = (text: string) => ({
    content: [{ type: "text", text }],
    isError: true,
  });
  const results = resultsOf(five, []);
  for (const id of ["r9", "r2", "zz"])
    assert.deepEqual(
      (await stream(w, results, { id })).body.result,
      err("No Ride with that id."),
    );
  for (const step of [0, 61])
    assert.deepEqual(
      (await stream(w, results, { id: "r3", step })).body.result,
      err("step must be a whole number of seconds from 1 to 60."),
    );
  const long = Array.from({ length: 21601 }, (_, i) => smp(i, 200, null, null));
  const big = resultsOf(long, []);
  assert.deepEqual(
    (await stream(w, big, { id: "r3" })).body.result,
    err(
      "This Ride has too many seconds for step 1. Ask again with a step of at least 2.",
    ),
  );
  const ok = await stream(w, big, { id: "r3", step: 2 });
  assert.equal(ok.body.result?.structuredContent?.second.length, 10801);
});

test("2279-S3 the tools list names get_ride_stream and the worker serves it", async () => {
  const w = world(base());
  const list = await streamCall(w, resultsOf(five, []), 2, "tools/list");
  const tools = list.body.result?.tools ?? [];
  assert.deepEqual(
    tools.map((t: { name: string }) => t.name),
    ["list_rides", "get_ride_summary", "get_ride_stream"],
  );
  assert.deepEqual(tools[2], {
    name: "get_ride_stream",
    description:
      "One of the signed-in Rider's Rides second by second: power, heart rate and cadence, or their averages over a step of 2 to 60 seconds. At most 21600 points an answer.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "A Ride id from list_rides" },
        step: {
          type: "integer",
          minimum: 1,
          maximum: 60,
          description: "Seconds per point, 1 when left out",
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "streamTools(neonRideResultsDb(databaseUrl),neonRideRecordsDb(databaseUrl),neonAiDailyDb(databaseUrl),()=>Date.now())",
    ),
  );
  assert.ok(
    src.includes(
      "rideTools(neonRideRecordsDb(databaseUrl),neonRideResultsDb(databaseUrl))",
    ),
  );
});

const fitnessDesc = [
  "The signed-in Rider's Fitness, Fatigue, Form and load for each day between two days (both included), as btc last worked them out.",
  "Seconds the signed-in Rider rode in each power zone (Z1 to Z7) on Rides that started between two days (UTC, both included), at their FTP today.",
];
const fitnessSchema = {
  type: "object",
  properties: {
    from: { type: "string", description: "First day, YYYY-MM-DD" },
    to: { type: "string", description: "Last day, YYYY-MM-DD" },
  },
  required: ["from", "to"],
  additionalProperties: false,
};
const fitnessWorld = (
  extraRow: object = {},
  extraResult: object = {},
  boom = false,
) => {
  const users: string[] = [];
  const calls: unknown[] = [];
  const asked: unknown[] = [];
  const row = (day: string, o: object): DailyFitnessRow =>
    JSON.parse(JSON.stringify({ day, distanceMeters: 0, ...o }));
  const rows: Record<string, ReturnType<typeof row>[]> = {
    u1: [
      row("2026-11-30", {
        load: 10,
        rideCount: 1,
        durationSeconds: 600,
        fitness: 40,
        fatigue: 50,
        form: -10,
      }),
      row("2026-12-01", {
        load: 60.4,
        rideCount: 1,
        durationSeconds: 3600,
        fitness: 41.6,
        fatigue: 55.2,
        form: -13.6,
        ...extraRow,
      }),
      row("2026-12-02", {
        load: 0,
        rideCount: 0,
        durationSeconds: 0,
        fitness: 40.6,
        fatigue: 47.4,
        form: -6.8,
      }),
    ],
    u2: [row("2026-12-01", { load: 1, fitness: 1, fatigue: 1, form: 1 })],
  };
  const daily = {
    async range(userId: string, from: string, to: string) {
      if (boom) throw new Error("SECRET-db");
      users.push(userId);
      calls.push([userId, from, to]);
      return (rows[userId] ?? []).filter((r) => r.day >= from && r.day <= to);
    },
  };
  const res = (o: object): RideResult => JSON.parse(JSON.stringify(o));
  const held: Record<string, ReturnType<typeof res>[]> = {
    u1: [
      res({
        id: "a",
        startedAt: Date.UTC(2026, 11, 1, 8),
        hasPower: true,
        powerBands: { "100": 600, "200": 1200, "300": 300 },
        ...extraResult,
      }),
      res({
        id: "b",
        startedAt: Date.UTC(2026, 11, 2, 8),
        hasPower: false,
        powerBands: {},
      }),
      res({
        id: "c",
        startedAt: Date.UTC(2026, 10, 30, 8),
        hasPower: true,
        powerBands: { "200": 999 },
      }),
    ],
    u2: [
      res({
        id: "d",
        startedAt: Date.UTC(2026, 11, 1, 9),
        hasPower: true,
        powerBands: { "200": 777 },
      }),
    ],
  };
  const results = {
    async listResults(userId: string, parts?: unknown) {
      asked.push([userId, parts]);
      return held[userId] ?? [];
    },
  };
  return { users, calls, asked, daily, results };
};
const withFtp = {
  async allSettings() {
    return { ftp: { value: 250, at: 1 } };
  },
};
const noFtp = {
  async allSettings() {
    return {};
  },
};
const fitnessAsk = async (
  w: ReturnType<typeof fitnessWorld>,
  settings: typeof withFtp | typeof noFtp,
  method: string,
  params: unknown,
  id = 1,
) => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools: fitness?.fitnessTools(w.daily, w.results, settings) ?? [],
    },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};
const callTool = (name: string, args: object) => ({ name, arguments: args });
const errText = (text: string) => ({
  content: [{ type: "text", text }],
  isError: true,
});

test("2284-S1 get_fitness reads stored days and rejects bad ranges", async () => {
  const w = fitnessWorld();
  const a = await fitnessAsk(
    w,
    withFtp,
    "tools/call",
    callTool("get_fitness", { from: "2026-12-01", to: "2026-12-03" }),
  );
  assert.deepEqual(a.body?.result?.structuredContent, {
    days: [
      { day: "2026-12-01", fitness: 42, fatigue: 55, form: -14, load: 60 },
      { day: "2026-12-02", fitness: 41, fatigue: 47, form: -7, load: 0 },
    ],
  });
  assert.deepEqual(w.calls, [["u1", "2026-12-01", "2026-12-03"]]);
  assert.deepEqual([...new Set(w.users)], ["u1"]);
  const b = await fitnessAsk(
    w,
    withFtp,
    "tools/call",
    callTool("get_fitness", { from: "2026-12-05", to: "2026-12-01" }),
  );
  assert.deepEqual(
    b.body?.result,
    errText(
      "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.",
    ),
  );
});

test("2284-S2 get_time_in_zones adds band seconds per zone at today's FTP", async () => {
  const w = fitnessWorld();
  const a = await fitnessAsk(
    w,
    withFtp,
    "tools/call",
    callTool("get_time_in_zones", { from: "2026-12-01", to: "2026-12-03" }),
  );
  const names = [
    "Active recovery",
    "Endurance",
    "Tempo",
    "Threshold",
    "VO2max",
    "Anaerobic",
    "Neuromuscular",
  ];
  const secs = [600, 0, 1200, 0, 300, 0, 0];
  assert.deepEqual(a.body?.result?.structuredContent, {
    ftp: 250,
    zones: names.map((name, i) => ({
      zone: `Z${i + 1}`,
      name,
      seconds: secs[i],
    })),
    ridesWithoutPower: 1,
  });
  assert.deepEqual(w.asked, [
    ["u1", { samples: false, drift: false, only: "bands" }],
  ]);
  const b = await fitnessAsk(
    w,
    noFtp,
    "tools/call",
    callTool("get_time_in_zones", { from: "2026-12-01", to: "2026-12-03" }),
  );
  assert.deepEqual(
    b.body?.result,
    errText("Set an FTP in btc first: zones are worked out from it."),
  );
});

test("2284-S3 the fitness tools leak nothing and the worker serves them", async () => {
  const w = fitnessWorld(
    { token: "SECRET-token" },
    {
      lines: ["SECRET-line"],
      samples: [{ second: 0, power: 1, lat: 51, lng: 0 }],
      drift: "SECRET-drift",
    },
  );
  const list = await fitnessAsk(w, withFtp, "tools/list", {});
  const tools = list.body?.result?.tools ?? [];
  assert.deepEqual(
    tools.map((t: { name: string }) => t.name),
    ["get_fitness", "get_time_in_zones"],
  );
  assert.deepEqual(
    tools.map((t: { description: string; inputSchema: unknown }) => [
      t.description,
      t.inputSchema,
    ]),
    fitnessDesc.map((d) => [d, fitnessSchema]),
  );
  for (const n of ["get_fitness", "get_time_in_zones"]) {
    const r = await fitnessAsk(
      w,
      withFtp,
      "tools/call",
      callTool(n, { from: "2026-12-01", to: "2026-12-03" }),
    );
    assert.equal(r.body?.result?.isError, undefined);
    assert.ok(r.body?.result);
    for (const bad of ["SECRET", "lat", "lng"])
      assert.ok(!r.text.includes(bad), bad);
  }
  const boom = await fitnessAsk(
    fitnessWorld({}, {}, true),
    withFtp,
    "tools/call",
    callTool("get_fitness", { from: "2026-12-01", to: "2026-12-03" }),
    9,
  );
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "fitnessTools(neonDailyFitnessDb(databaseUrl),neonRideResultsDb(databaseUrl),neonRideSettingsDb(databaseUrl))",
    ),
  );
});

const jsonAs = <T>(o: object): T => JSON.parse(JSON.stringify(o));
const profAsked: unknown[] = [];
const profRow = (
  id: string,
  at: number,
  outdoor: boolean,
  hasPower: boolean,
  bests: (number | null)[],
) => jsonAs<RideResult>({ id, startedAt: at, outdoor, hasPower, bests });
const profResults = (boom = false) => ({
  async listResults(userId: string, parts?: unknown) {
    profAsked.push([userId, parts]);
    if (boom) throw new Error("SECRET-db");
    if (userId === "u2")
      return [
        profRow(
          "x",
          Date.UTC(2026, 11, 1, 8),
          false,
          true,
          [5000, 5000, 5000, 5000],
        ),
      ];
    return [
      profRow("a", Date.UTC(2026, 11, 1, 8), false, true, [800, 400, 300, 250]),
      profRow("b", Date.UTC(2026, 11, 10, 8), true, true, [
        900,
        380,
        null,
        240,
      ]),
      profRow(
        "old",
        Date.UTC(2026, 8, 1, 8),
        false,
        true,
        [1500, 600, 450, 400],
      ),
      profRow(
        "none",
        Date.UTC(2026, 11, 2, 8),
        false,
        false,
        [2000, 2000, 2000, 2000],
      ),
    ];
  },
});
const profSettings = (weight = true) => ({
  async allSettings(_userId: string) {
    return jsonAs<Settings>({
      ftp: { value: 250, at: 1 },
      ...(weight ? { riderWeight: { value: 75, at: 1 } } : {}),
      birthYear: { value: 1980, at: 1 },
      compareWith: { value: "men", at: 1 },
      thresholdHeartRate: { value: 170, at: 1 },
      spotifyTokens: { value: "SECRET-spotify", at: 1 },
      intervals: { value: { apiKey: "SECRET-key" }, at: 1 },
    });
  },
});
const profAsk = async (
  results: ReturnType<typeof profResults>,
  settings: { allSettings(u: string): Promise<Settings> },
  method: string,
  params: unknown,
  id = 1,
) => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools:
        profile?.profileTools(results, settings, () =>
          Date.UTC(2026, 11, 30, 12),
        ) ?? [],
    },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};

test("2291-S1 get_power_profile answers the profile with the weakest duration", async () => {
  profAsked.length = 0;
  const a = await profAsk(profResults(), profSettings(), "tools/call", {
    name: "get_power_profile",
    arguments: {},
  });
  assert.deepEqual(a.body?.result?.structuredContent, {
    days: 90,
    ageGroup: "40–49",
    comparedWith: "men",
    durations: [
      {
        seconds: 5,
        label: "5 seconds",
        watts: 900,
        wattsPerKg: 12,
        percentile: 86,
        rideId: "b",
      },
      {
        seconds: 60,
        label: "1 minute",
        watts: 400,
        wattsPerKg: 5.33,
        percentile: 71,
        rideId: "a",
      },
      {
        seconds: 300,
        label: "5 minutes",
        watts: 300,
        wattsPerKg: 4,
        percentile: 73,
        rideId: "a",
      },
      {
        seconds: 1200,
        label: "20 minutes",
        watts: 250,
        wattsPerKg: 3.33,
        percentile: 69,
        rideId: "a",
      },
    ],
    weakest: {
      seconds: 1200,
      zone: "Z4",
      sentence: "Your 20-minute power is your weakest area: Z4 Threshold.",
    },
    needsWeight: false,
  });
  assert.deepEqual(profAsked, [
    ["u1", { samples: false, drift: false, only: "bests" }],
  ]);
  const b = await profAsk(profResults(), profSettings(false), "tools/call", {
    name: "get_power_profile",
    arguments: {},
  });
  const sc = b.body?.result?.structuredContent;
  for (const d of sc?.durations ?? []) {
    assert.equal(d.wattsPerKg, null);
    assert.equal(d.percentile, null);
  }
  assert.equal(sc?.weakest, null);
  assert.equal(sc?.needsWeight, true);
  assert.ok(!a.text.includes("SECRET") && !b.text.includes("SECRET"));
});

test("2291-S2 get_settings answers FTP, weight, heart rate and the zones", async () => {
  const a = await profAsk(profResults(), profSettings(), "tools/call", {
    name: "get_settings",
    arguments: {},
  });
  assert.deepEqual(a.body?.result?.structuredContent, {
    ftp: 250,
    weightKg: 75,
    thresholdHeartRate: 170,
    zones: [
      {
        zone: "Z1",
        name: "Active recovery",
        fromPercent: 0,
        toPercent: 55,
        fromWatts: 0,
        toWatts: 138,
      },
      {
        zone: "Z2",
        name: "Endurance",
        fromPercent: 56,
        toPercent: 75,
        fromWatts: 140,
        toWatts: 188,
      },
      {
        zone: "Z3",
        name: "Tempo",
        fromPercent: 76,
        toPercent: 90,
        fromWatts: 190,
        toWatts: 225,
      },
      {
        zone: "Z4",
        name: "Threshold",
        fromPercent: 91,
        toPercent: 105,
        fromWatts: 228,
        toWatts: 263,
      },
      {
        zone: "Z5",
        name: "VO2max",
        fromPercent: 106,
        toPercent: 120,
        fromWatts: 265,
        toWatts: 300,
      },
      {
        zone: "Z6",
        name: "Anaerobic",
        fromPercent: 121,
        toPercent: 150,
        fromWatts: 303,
        toWatts: 375,
      },
      {
        zone: "Z7",
        name: "Neuromuscular",
        fromPercent: 151,
        toPercent: null,
        fromWatts: 378,
        toWatts: null,
      },
    ],
  });
  const b = await profAsk(
    profResults(),
    {
      async allSettings() {
        return jsonAs<Settings>({});
      },
    },
    "tools/call",
    { name: "get_settings", arguments: {} },
  );
  const sc = b.body?.result?.structuredContent;
  assert.equal(sc?.ftp, null);
  assert.equal(sc?.weightKg, null);
  assert.equal(sc?.thresholdHeartRate, null);
  assert.deepEqual(
    sc?.zones?.map(
      (z: {
        fromPercent: number;
        toPercent: number | null;
        fromWatts: null;
        toWatts: null;
      }) => [z.fromPercent, z.toPercent, z.fromWatts, z.toWatts],
    ),
    [
      [0, 55, null, null],
      [56, 75, null, null],
      [76, 90, null, null],
      [91, 105, null, null],
      [106, 120, null, null],
      [121, 150, null, null],
      [151, null, null, null],
    ],
  );
  assert.ok(!a.text.includes("SECRET") && !b.text.includes("SECRET"));
});

test("2291-S3 the profile tools are listed, fail safely and the worker serves them", async () => {
  const list = await profAsk(profResults(), profSettings(), "tools/list", {});
  const tools = list.body?.result?.tools ?? [];
  const schema = {
    type: "object",
    properties: {},
    additionalProperties: false,
  };
  assert.deepEqual(
    tools.map(
      (t: { name: string; description: string; inputSchema: unknown }) => [
        t.name,
        t.description,
        t.inputSchema,
      ],
    ),
    [
      [
        "get_power_profile",
        "The signed-in Rider's Power Profile over the last 90 days: best watts, watts per kilo and percentile for 5 seconds, 1, 5 and 20 minutes, and their weakest duration.",
        schema,
      ],
      [
        "get_settings",
        "The signed-in Rider's settings that shape their numbers: FTP, weight, threshold heart rate and power zones in percent of FTP and in watts.",
        schema,
      ],
    ],
  );
  const boom = await profAsk(
    profResults(true),
    profSettings(),
    "tools/call",
    { name: "get_power_profile", arguments: {} },
    9,
  );
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "profileTools(neonRideResultsDb(databaseUrl),neonRideSettingsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

const wkAsked: string[] = [];
const wkStore = (boom = false) => ({
  async list(userId: string) {
    wkAsked.push(userId);
    if (boom) throw new Error("SECRET-db");
    if (userId === "u2")
      return [{ id: "x", name: "SECRET-other", text: "-1m 50%", at: 1 }];
    return [
      {
        id: "w2",
        name: "Sweet spot",
        text: "Main 2x\n-5m 105%\n-3m 150w",
        at: 2,
      },
      { id: "w1", name: "Easy", text: "Warm up\n-10m ramp 50-70%", at: 1 },
      { id: "bad", name: "Broken", text: "nonsense\n-xx 50%", at: 3 },
    ];
  },
});
const wkPlans = {
  async list(userId: string) {
    if (userId !== "u1") return [];
    return [
      { date: "2027-01-05", name: "Tempo", text: "-1h 80%", load: 61.6, at: 1 },
      { date: "2027-01-02", name: "Easy", text: "-1h 60%", load: null, at: 1 },
      { date: "2026-12-31", name: "Before", text: "-1h 60%", load: 40, at: 1 },
      { date: "2027-01-09", name: "After", text: "-1h 60%", load: 40, at: 1 },
    ];
  },
};
const wkAsk = async (method: string, params: unknown, boom = false, id = 1) => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    { verify, tools: workouts?.workoutTools(wkStore(boom), wkPlans) ?? [] },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};
const wkCall = (name: string, args: unknown) =>
  wkAsk("tools/call", { name, arguments: args });
const wkErr = (text: string) => ({
  content: [{ type: "text", text }],
  isError: true,
});

test("2294-S1 list_workouts answers id and name sorted, for the signed-in Rider only", async () => {
  wkAsked.length = 0;
  const r = await wkCall("list_workouts", {});
  assert.deepEqual(r.body?.result?.structuredContent, {
    workouts: [
      { id: "bad", name: "Broken" },
      { id: "w1", name: "Easy" },
      { id: "w2", name: "Sweet spot" },
    ],
    next: null,
  });
  assert.deepEqual(wkAsked, ["u1"]);
  assert.ok(!r.text.includes("SECRET"));
});

test("2294-S2 get_workout answers the steps and fails safely", async () => {
  const a = await wkCall("get_workout", { id: "w2" });
  assert.deepEqual(a.body?.result?.structuredContent, {
    id: "w2",
    name: "Sweet spot",
    durationSeconds: 960,
    steps: [
      {
        label: "Main",
        durationSeconds: 300,
        target: { kind: "steady", value: 105, unit: "%" },
        repeat: { index: 1, count: 2 },
      },
      {
        label: "Main",
        durationSeconds: 180,
        target: { kind: "steady", value: 150, unit: "w" },
        repeat: { index: 1, count: 2 },
      },
      {
        label: "Main",
        durationSeconds: 300,
        target: { kind: "steady", value: 105, unit: "%" },
        repeat: { index: 2, count: 2 },
      },
      {
        label: "Main",
        durationSeconds: 180,
        target: { kind: "steady", value: 150, unit: "w" },
        repeat: { index: 2, count: 2 },
      },
    ],
  });
  const b = await wkCall("get_workout", { id: "w1" });
  assert.deepEqual(b.body?.result?.structuredContent, {
    id: "w1",
    name: "Easy",
    durationSeconds: 600,
    steps: [
      {
        label: "Warm up",
        durationSeconds: 600,
        target: { kind: "ramp", from: 50, to: 70, unit: "%" },
        repeat: null,
      },
    ],
  });
  const c = await wkCall("get_workout", { id: "bad" });
  assert.deepEqual(c.body?.result, wkErr("That Workout's text can't be read."));
  for (const id of ["x", "nope", 5]) {
    const d = await wkCall("get_workout", { id });
    assert.deepEqual(d.body?.result, wkErr("No Workout with that id."));
  }
});

test("2294-S3 list_planned_workouts answers the days asked and refuses bad ones", async () => {
  const a = await wkCall("list_planned_workouts", {
    from: "2027-01-01",
    to: "2027-01-05",
  });
  assert.deepEqual(a.body?.result?.structuredContent, {
    planned: [
      { date: "2027-01-02", name: "Easy", load: null },
      { date: "2027-01-05", name: "Tempo", load: 62 },
    ],
    next: null,
  });
  for (const args of [
    { from: "2027-01-05", to: "2027-01-01" },
    { from: "2027-01-01", to: "2028-01-03" },
    { from: "x", to: "2027-01-01" },
  ]) {
    const r = await wkCall("list_planned_workouts", args);
    assert.deepEqual(
      r.body?.result,
      wkErr(
        "from and to must be days written YYYY-MM-DD, from no later than to and at most 366 days apart.",
      ),
    );
  }
});

test("2294-S4 the workout tools are listed, fail safely and the worker serves them", async () => {
  const list = await wkAsk("tools/list", {});
  const tools = list.body?.result?.tools ?? [];
  assert.deepEqual(
    tools.map((t: { name: string }) => t.name),
    ["list_workouts", "get_workout", "list_planned_workouts"],
  );
  const days = {
    type: "object",
    properties: {
      from: { type: "string", description: "First day, YYYY-MM-DD" },
      to: { type: "string", description: "Last day, YYYY-MM-DD" },
      cursor: {
        type: "string",
        description: "The next of the previous answer, to get the following 50",
      },
    },
    required: ["from", "to"],
    additionalProperties: false,
  };
  assert.deepEqual(tools, [
    {
      name: "list_workouts",
      description:
        "The signed-in Rider's saved Workouts: id and name, sorted by name, 50 at a time (next gives the cursor for the following 50).",
      inputSchema: {
        type: "object",
        properties: {
          cursor: {
            type: "string",
            description:
              "The next of the previous answer, to get the following 50",
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: "get_workout",
      description:
        "One of the signed-in Rider's saved Workouts: name, total seconds and its steps with their targets.",
      inputSchema: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "A Workout id from list_workouts",
          },
        },
        required: ["id"],
        additionalProperties: false,
      },
    },
    {
      name: "list_planned_workouts",
      description:
        "The Workouts the signed-in Rider has planned between two days (both included), with name, date and load, by date, 50 at a time (next gives the cursor for the following 50).",
      inputSchema: days,
    },
  ]);
  const boom = await wkAsk(
    "tools/call",
    { name: "list_workouts", arguments: {} },
    true,
    9,
  );
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "workoutTools(neonWorkoutRecordsDb(databaseUrl),neonPlanRecordsDb(databaseUrl))",
    ),
  );
});

const fcDay = (
  day: string,
  fitness: number,
  fatigue: number,
  form: number,
) => ({
  day,
  load: 0,
  rideCount: 0,
  durationSeconds: 0,
  distanceMeters: 0,
  fitness,
  fatigue,
  form,
});
const fcStores = (rows: Record<string, DailyFitnessRow[]>) => {
  const asked: [string, string][] = [];
  const planAsked: string[] = [];
  const daily = {
    async before(userId: string, day: string) {
      asked.push([userId, day]);
      const mine = (rows[userId] ?? []).filter((r) => r.day < day);
      return mine[mine.length - 1] ?? null;
    },
  };
  const p = (date: string, name: string, load: number | null) => ({
    date,
    name,
    load,
    text: "SECRET-text",
    at: 1,
  });
  const held: Record<string, ReturnType<typeof p>[]> = {
    u1: [
      p("2026-12-29", "Missed", 100),
      p("2026-12-30", "SECRET-today", 20),
      p("2026-12-31", "A", 70),
      p("2026-12-31", "B", 10),
      p("2027-01-02", "C", 35.6),
      p("2027-01-03", "D", null),
      p("2027-02-01", "Far", 99),
    ],
    u2: [p("2026-12-31", "X", 500)],
  };
  const plans = {
    async list(userId: string) {
      planAsked.push(userId);
      return held[userId] ?? [];
    },
  };
  return { asked, planAsked, daily, plans };
};
const fcNow = () => Date.UTC(2026, 11, 30, 12);
const fcAsk = async (
  daily: { before(u: string, d: string): Promise<DailyFitnessRow | null> },
  plans: { list(u: string): Promise<PlanRecordRow[]> },
  id: number,
  method: string,
  params: unknown,
) => {
  const tools = forecast?.forecastTools(daily, plans, fcNow);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    { verify, tools: tools ?? [] },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};

test("2297-S1 get_fitness_forecast steps the next 30 days from the latest Fitness and the plans", async () => {
  const s = fcStores({
    u1: [fcDay("2026-12-27", 49, 45, 0), fcDay("2026-12-28", 50, 40, 12)],
    u2: [fcDay("2026-12-29", 999, 999, 0)],
  });
  const r = await fcAsk(s.daily, s.plans, 3, "tools/call", {
    name: "get_fitness_forecast",
    arguments: {},
  });
  const out = r.body?.result?.structuredContent;
  assert.equal(out?.today, "2026-12-30");
  assert.equal(out?.days?.length, 30);
  assert.deepEqual(out?.days?.slice(0, 4), [
    {
      day: "2026-12-31",
      plannedLoad: 80,
      fitness: 48.9,
      fatigue: 39,
      form: 15.4,
    },
    {
      day: "2027-01-01",
      plannedLoad: 0,
      fitness: 47.7,
      fatigue: 33.8,
      form: 9.9,
    },
    {
      day: "2027-01-02",
      plannedLoad: 36,
      fitness: 47.5,
      fatigue: 34.1,
      form: 13.9,
    },
    {
      day: "2027-01-03",
      plannedLoad: 0,
      fitness: 46.3,
      fatigue: 29.5,
      form: 13.4,
    },
  ]);
  assert.deepEqual(out?.days?.[29], {
    day: "2027-01-29",
    plannedLoad: 0,
    fitness: 25,
    fatigue: 0.7,
    form: 24.7,
  });
  assert.deepEqual(s.asked, [["u1", "9999-12-31"]]);
  assert.deepEqual(s.planAsked, ["u1"]);
  assert.ok(!r.text.includes("SECRET"));
  const none = fcStores({});
  const e = await fcAsk(none.daily, none.plans, 4, "tools/call", {
    name: "get_fitness_forecast",
    arguments: {},
  });
  assert.deepEqual(e.body?.result?.structuredContent, {
    today: "2026-12-30",
    days: [],
  });
});

test("2297-S2 the forecast tool is listed, fails safely and the worker serves it", async () => {
  const s = fcStores({ u1: [fcDay("2026-12-28", 50, 40, 12)] });
  const list = await fcAsk(s.daily, s.plans, 2, "tools/list", {});
  assert.deepEqual(list.body?.result?.tools, [
    {
      name: "get_fitness_forecast",
      description:
        "The signed-in Rider's Fitness, Fatigue and Form for each of the next 30 days, if they ride only what they have planned.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const bad = await fcAsk(
    {
      async before() {
        throw new Error("SECRET-db");
      },
    },
    s.plans,
    9,
    "tools/call",
    { name: "get_fitness_forecast", arguments: {} },
  );
  assert.equal(bad.status, 200);
  assert.deepEqual(bad.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "forecastTools(neonDailyFitnessDb(databaseUrl),neonPlanRecordsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

const lapRow = (o: Record<string, unknown>) => ({
  kind: "step",
  stepIndex: 0,
  skipped: false,
  heartRateTarget: null,
  secondsOnTarget: null,
  ...o,
});
const lapAnalyses = (r3Laps: unknown[]) => {
  const lapAsked: [string, string][] = [];
  return {
    lapAsked,
    async getAnalysis(userId: string, id: string) {
      lapAsked.push([userId, id]);
      if (userId === "u1" && id === "r3")
        return {
          hasPower: true,
          analysis: {
            name: "SECRET-name",
            chart: { time: [0], power: [1], heartRate: [null], target: [null] },
            laps: r3Laps,
          },
        };
      if (userId === "u1" && id === "r1")
        return { hasPower: false, analysis: { laps: [] } };
      return null;
    },
  };
};
const lapCall = async (
  store: Store,
  analyses: ReturnType<typeof lapAnalyses>,
  id: number,
  method: string,
  params: unknown,
) => {
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    { verify, tools: rides?.rideTools(store, analyses) },
  );
  const text = (await r?.text()) ?? "";
  return { text, body: JSON.parse(text || "null") };
};

test("2297-S3 get_ride_summary adds the laps of a Ride, at most 200", async () => {
  const w = world(base());
  const a = lapAnalyses([
    lapRow({
      kind: "step",
      label: "Warm up",
      startSecond: 0,
      sampleCount: 600,
      averagePower: 150.4,
      averageHeartRate: 120.6,
      averageTarget: 150,
      targetAccuracy: 100.26,
    }),
    lapRow({
      kind: "manual",
      stepIndex: 1,
      label: "Lap (Main)",
      startSecond: 600,
      sampleCount: 300,
      averagePower: 251.5,
      averageHeartRate: null,
      averageTarget: 250,
      targetAccuracy: 100.6,
    }),
    lapRow({
      stepIndex: 2,
      label: "Main",
      skipped: true,
      startSecond: 900,
      sampleCount: 0,
      averagePower: null,
      averageHeartRate: null,
      averageTarget: null,
      targetAccuracy: null,
    }),
  ]);
  const r3 = await lapCall(w.store, a, 5, "tools/call", {
    name: "get_ride_summary",
    arguments: { id: "r3" },
  });
  assert.deepEqual(r3.body.result.structuredContent, {
    id: "r3",
    name: "Hill loop",
    startedAt: "2026-12-03T18:00:00.000Z",
    durationSeconds: 5400,
    load: 95,
    outdoor: true,
    averagePower: 182,
    averageHeartRate: 141,
    distanceMeters: 42100,
    averageSpeedKmPerHour: 28.1,
    caloriesKcalEstimate: 1068,
    climbMeters: null,
    powerGraph: [
      { percentOfFtp: 72, zone: 2 },
      { percentOfFtp: 105, zone: 4 },
    ],
    laps: [
      {
        label: "Warm up",
        startSecond: 0,
        durationSeconds: 600,
        averagePower: 150,
        averageHeartRate: 121,
        targetPower: 150,
        targetAccuracy: 100,
        skipped: false,
      },
      {
        label: "Lap (Main)",
        startSecond: 600,
        durationSeconds: 300,
        averagePower: 252,
        averageHeartRate: null,
        targetPower: 250,
        targetAccuracy: 101,
        skipped: false,
      },
      {
        label: "Main",
        startSecond: 900,
        durationSeconds: 0,
        averagePower: null,
        averageHeartRate: null,
        targetPower: null,
        targetAccuracy: null,
        skipped: true,
      },
    ],
  });
  const r1 = await lapCall(w.store, a, 6, "tools/call", {
    name: "get_ride_summary",
    arguments: { id: "r1" },
  });
  assert.ok(!("laps" in r1.body.result.structuredContent));
  assert.equal(r1.body.result.structuredContent.id, "r1");
  const r9 = await lapCall(w.store, a, 7, "tools/call", {
    name: "get_ride_summary",
    arguments: { id: "r9" },
  });
  assert.deepEqual(r9.body.result, {
    content: [{ type: "text", text: "No Ride with that id." }],
    isError: true,
  });
  assert.deepEqual(a.lapAsked, [
    ["u1", "r3"],
    ["u1", "r1"],
  ]);
  assert.ok(!(r3.text + r1.text + r9.text).includes("SECRET"));
  const many = lapAnalyses(
    Array.from({ length: 250 }, (_, i) =>
      lapRow({ label: `L${i}`, startSecond: i, sampleCount: 1 }),
    ),
  );
  const big = await lapCall(w.store, many, 8, "tools/call", {
    name: "get_ride_summary",
    arguments: { id: "r3" },
  });
  assert.equal(big.body.result.structuredContent.laps.length, 200);
});

test("2297-S4 the Ride summary description names the laps and the worker passes the results store", async () => {
  const w = world(base());
  const list = await lapCall(w.store, lapAnalyses([]), 2, "tools/list", {});
  const t = list.body.result.tools.find(
    (x: { name: string }) => x.name === "get_ride_summary",
  );
  assert.equal(
    t.description,
    "One of the signed-in Rider's Rides: name, start, duration, load, outdoor or not, distance in metres, average speed in km/h, calories, metres climbed, average power and heart rate, its power graph and, when it has them, its laps. Calories are an estimate worked out from power. A figure btc does not have is null.",
  );
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "rideTools(neonRideRecordsDb(databaseUrl),neonRideResultsDb(databaseUrl))",
    ),
  );
});

const aiDb = () => {
  const pg = new PGlite();
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  return dbMod?.neonAiToolsDb?.("postgres://none", sql);
};

test("2301-S1 each AI tool that reads an account is noted and a taken-off one is refused", async () => {
  const db = aiDb();
  const looked: string[] = [];
  const appName = async (c: string) => {
    looked.push(c);
    return c === "cl_claude" ? "Claude" : "";
  };
  const ids: Record<string, { userId: string; clientId?: string }> = {
    good: { userId: "u1", clientId: "cl_claude" },
    gpt: { userId: "u1", clientId: "cl_gpt" },
    other: { userId: "u2", clientId: "cl_claude" },
    plain: { userId: "u3" },
  };
  const verify = async (t: string) => ids[t] ?? null;
  let t = 0;
  assert.ok(db);
  const allow = aiTools?.aiToolGate(db, appName, () => t);
  const ping = async (token: string, at: number) => {
    t = at;
    return mcp?.handleMcp(
      post('{"jsonrpc":"2.0","id":1,"method":"ping"}', token),
      { verify, allow },
    );
  };
  for (const at of [1000, 2000]) {
    const r = await ping("good", at);
    assert.equal(r?.status, 200);
    assert.deepEqual(await r?.json(), { jsonrpc: "2.0", id: 1, result: {} });
  }
  assert.deepEqual(await db?.list("u1"), [
    { clientId: "cl_claude", name: "Claude", lastUsedAt: 2000 },
  ]);
  assert.deepEqual(looked, ["cl_claude"]);
  await ping("gpt", 2500);
  await ping("gpt", 2600);
  assert.deepEqual(looked, ["cl_claude", "cl_gpt", "cl_gpt"]);
  assert.deepEqual(await db?.list("u1"), [
    { clientId: "cl_gpt", name: "", lastUsedAt: 2600 },
    { clientId: "cl_claude", name: "Claude", lastUsedAt: 2000 },
  ]);
  await ping("other", 3000);
  assert.deepEqual(await db?.list("u2"), [
    { clientId: "cl_claude", name: "Claude", lastUsedAt: 3000 },
  ]);
  assert.equal((await ping("plain", 3500))?.status, 200);
  assert.deepEqual(await db?.list("u3"), []);
  assert.equal(await db?.remove("u1", "cl_claude"), true);
  assert.equal(await db?.remove("u1", "cl_claude"), false);
  const gone = await ping("good", 4000);
  assert.equal(gone?.status, 403);
  assert.equal(gone?.headers.get("content-type"), "application/json");
  assert.equal(gone?.headers.get("WWW-Authenticate"), null);
  assert.deepEqual(await gone?.json(), {
    jsonrpc: "2.0",
    id: null,
    error: {
      code: -32001,
      message: "This AI tool was removed from this btc account in Settings.",
    },
  });
  assert.deepEqual(await db?.list("u1"), [
    { clientId: "cl_gpt", name: "", lastUsedAt: 2600 },
  ]);
  assert.equal((await ping("other", 5000))?.status, 200);
  const bad = await mcp?.handleMcp(
    post('{"jsonrpc":"2.0","id":1,"method":"ping"}', "good"),
    {
      verify,
      allow: async () => {
        throw new Error("SECRET-db");
      },
    },
  );
  assert.equal(bad?.status, 503);
  assert.deepEqual(await bad?.json(), {
    jsonrpc: "2.0",
    id: null,
    error: { code: -32603, message: "Internal error" },
  });
});

test("2301-S2 the Clerk grant carries the AI tool and its name is looked up", async () => {
  const g = (clientId: string) => ({
    subject: "u1",
    revoked: false,
    expired: false,
    clientId,
  });
  assert.deepEqual(
    await auth?.clerkOAuthAuth?.("sk", async () => g("cl_claude"))?.verify("t"),
    { userId: "u1", clientId: "cl_claude" },
  );
  assert.deepEqual(
    await auth?.clerkOAuthAuth?.("sk", async () => g(""))?.verify("t"),
    { userId: "u1" },
  );
  const asked: unknown[] = [];
  const list = async (q: unknown) => {
    asked.push(q);
    return {
      data: [
        { clientId: "cl_claudeX", name: "Not it" },
        { clientId: "cl_claude", name: " Claude " },
      ],
    };
  };
  assert.equal(await auth?.clerkAppName?.("sk", list)("cl_claude"), "Claude");
  assert.deepEqual(asked, [{ nameQuery: "cl_claude" }]);
  assert.equal(
    await auth?.clerkAppName?.("sk", async () => ({ data: [] }))("cl_claude"),
    "",
  );
  assert.equal(
    await auth?.clerkAppName?.("sk", async () => {
      throw new Error("no");
    })("cl_claude"),
    "",
  );
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replaceAll(",)", ")");
  assert.ok(
    src.includes(
      "verify:clerkOAuthAuth(secretKey).verify,allow:aiToolGate(neonAiToolsDb(databaseUrl),clerkAppName(secretKey),()=>Date.now())",
    ),
  );
});

test("2301-S3 a Rider lists and takes off their AI tools", async () => {
  const db = aiDb();
  await db?.put("u1", {
    clientId: "cl_claude",
    name: "Claude",
    lastUsedAt: 2000,
  });
  await db?.put("u1", { clientId: "cl_gpt", name: "", lastUsedAt: 5000 });
  await db?.put("u2", {
    clientId: "cl_other",
    name: "Other",
    lastUsedAt: 9000,
  });
  const a = {
    verify: async (t: string) => (t === "t1" ? { userId: "u1" } : null),
  };
  assert.ok(db);
  const h = (method: string, authorization?: string, clientId?: string) =>
    aiTools?.handleAiTools(
      { method, authorization, query: { clientId } },
      { auth: a, db },
    );
  assert.deepEqual(await h("GET", "Bearer t1"), {
    status: 200,
    body: {
      tools: [
        { clientId: "cl_gpt", name: "", lastUsedAt: 5000 },
        { clientId: "cl_claude", name: "Claude", lastUsedAt: 2000 },
      ],
    },
  });
  assert.deepEqual(await h("GET"), {
    status: 401,
    body: { error: "Sign in required." },
  });
  assert.deepEqual(await h("DELETE", "Bearer t1", "cl_claude"), {
    status: 200,
    body: { ok: true },
  });
  assert.deepEqual(await h("GET", "Bearer t1"), {
    status: 200,
    body: { tools: [{ clientId: "cl_gpt", name: "", lastUsedAt: 5000 }] },
  });
  const nope = { status: 404, body: { error: "No such AI tool." } };
  assert.deepEqual(await h("DELETE", "Bearer t1", "cl_other"), nope);
  assert.deepEqual(await h("DELETE", "Bearer t1", "cl_claude"), nope);
  assert.deepEqual(await db?.list("u2"), [
    { clientId: "cl_other", name: "Other", lastUsedAt: 9000 },
  ]);
  assert.deepEqual(await h("DELETE", "Bearer t1"), {
    status: 400,
    body: { error: "Bad change." },
  });
  assert.deepEqual(await h("PUT", "Bearer t1"), {
    status: 405,
    body: { error: "Not allowed." },
  });
  const broken = await aiTools?.handleAiTools(
    { method: "GET", authorization: "Bearer t1", query: {} },
    {
      auth: a,
      db: {
        ...db,
        list: async () => {
          throw new Error("x");
        },
      },
    },
  );
  assert.deepEqual(broken, {
    status: 503,
    body: { error: "The database is unavailable." },
  });
  await db?.put("u1", {
    clientId: "cl_claude",
    name: "Claude",
    lastUsedAt: 6000,
  });
  assert.deepEqual(
    (await db?.list("u1"))?.map((x) => x.clientId),
    ["cl_gpt"],
  );
  const res = await worker?.default.fetch(
    new Request("https://btc.example/api/ai-tools"),
    {
      CLERK_SECRET_KEY: "sk",
      ASSETS: { fetch: async () => new Response("") },
    },
  );
  assert.equal(res?.status, 503);
  assert.deepEqual(await res?.json(), { error: "Accounts are not set up." });
});

test("2309-S1 get_fitness_forecast counts today's plan when the latest stored day is today", async () => {
  const s = fcStores({
    u1: [fcDay("2026-12-29", 49, 45, 0), fcDay("2026-12-30", 50, 40, 10)],
  });
  const r = await fcAsk(s.daily, s.plans, 3, "tools/call", {
    name: "get_fitness_forecast",
    arguments: {},
  });
  const out = r.body?.result?.structuredContent;
  assert.equal(out?.today, "2026-12-30");
  assert.equal(out?.days?.length, 30);
  assert.deepEqual(out?.days?.slice(0, 3), [
    {
      day: "2026-12-31",
      plannedLoad: 80,
      fitness: 51.2,
      fatigue: 47.6,
      form: 7.8,
    },
    {
      day: "2027-01-01",
      plannedLoad: 0,
      fitness: 50,
      fatigue: 41.3,
      form: 3.5,
    },
    {
      day: "2027-01-02",
      plannedLoad: 36,
      fitness: 49.6,
      fatigue: 40.5,
      form: 8.7,
    },
  ]);
  assert.deepEqual(out?.days?.[29], {
    day: "2027-01-29",
    plannedLoad: 0,
    fitness: 26.1,
    fatigue: 0.9,
    form: 25.7,
  });
  assert.ok(!r.text.includes("SECRET"));
});

const pageAsk = async (tools: McpTool[], name: string, args: unknown) => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
      "good",
    ),
    { verify, tools },
  );
  const text = (await r?.text()) ?? "";
  return { text, result: JSON.parse(text || "null")?.result };
};
const pageErr = {
  content: [
    { type: "text", text: "cursor must be the next of the previous answer." },
  ],
  isError: true,
};

test("2309-S2 list_workouts comes 50 at a time with a cursor", async () => {
  const rows = Array.from({ length: 51 }, (_, k) => {
    const n = String(k).padStart(2, "0");
    return { id: `w${n}`, name: `W${n}`, text: "-1m 50%", at: 1 };
  }).reverse();
  const store = {
    async list() {
      return rows;
    },
  };
  const tools = workouts?.workoutTools(store, wkPlans) ?? [];
  const a = await pageAsk(tools, "list_workouts", {});
  const w = a.result?.structuredContent?.workouts;
  assert.equal(w?.length, 50);
  assert.deepEqual(w?.[0], { id: "w00", name: "W00" });
  assert.deepEqual(w?.[49], { id: "w49", name: "W49" });
  assert.equal(a.result?.structuredContent?.next, "50");
  const b = await pageAsk(tools, "list_workouts", { cursor: "50" });
  assert.deepEqual(b.result?.structuredContent, {
    workouts: [{ id: "w50", name: "W50" }],
    next: null,
  });
  for (const cursor of ["x", "-1"])
    assert.deepEqual(
      (await pageAsk(tools, "list_workouts", { cursor })).result,
      pageErr,
    );
});

test("2309-S3 list_planned_workouts comes 50 at a time with a cursor", async () => {
  const rows = Array.from({ length: 51 }, (_, k) => ({
    date: new Date(Date.UTC(2027, 0, 1 + k)).toISOString().slice(0, 10),
    name: `P${String(k).padStart(2, "0")}`,
    text: "SECRET-text",
    load: 10,
    at: 1,
  })).reverse();
  const store = {
    async list() {
      return rows;
    },
  };
  const tools = workouts?.workoutTools(wkStore(), store) ?? [];
  const q = { from: "2027-01-01", to: "2027-12-31" };
  const a = await pageAsk(tools, "list_planned_workouts", q);
  const p = a.result?.structuredContent?.planned;
  assert.equal(p?.length, 50);
  assert.deepEqual(p?.[0], { date: "2027-01-01", name: "P00", load: 10 });
  assert.deepEqual(p?.[49], { date: "2027-02-19", name: "P49", load: 10 });
  assert.equal(a.result?.structuredContent?.next, "50");
  const b = await pageAsk(tools, "list_planned_workouts", {
    ...q,
    cursor: "50",
  });
  assert.deepEqual(b.result?.structuredContent, {
    planned: [{ date: "2027-02-20", name: "P50", load: 10 }],
    next: null,
  });
  const c = await pageAsk(tools, "list_planned_workouts", {
    ...q,
    cursor: "x",
  });
  assert.deepEqual(c.result, pageErr);
  assert.ok(
    !a.text.includes("SECRET") &&
      !b.text.includes("SECRET") &&
      !c.text.includes("SECRET"),
  );
});

const seasonAsked: string[] = [];
const seasonAsk = async (
  stored: Record<string, unknown> | "boom",
  method: string,
  params: unknown,
  id = 1,
) => {
  const settings = {
    async allSettings(userId: string) {
      seasonAsked.push(userId);
      if (stored === "boom") throw new Error("SECRET-db");
      return jsonAs<Settings>(stored);
    },
  };
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools:
        season?.seasonTools(settings, () => Date.UTC(2026, 11, 30, 12)) ?? [],
    },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, text, body: JSON.parse(text || "null") };
};
const callSeason = (stored: Record<string, unknown> | "boom") =>
  seasonAsk(
    stored,
    "tools/call",
    { name: "get_season_plan", arguments: {} },
    9,
  );
const noPlan = {
  today: "2026-12-30",
  plan: null,
  message: "This Rider has no season plan in btc.",
};

test("2326-S1 get_season_plan answers the plan and today's phase", async () => {
  seasonAsked.length = 0;
  const a = await callSeason({
    seasonPlan: {
      value: {
        holdFitness: 70,
        goals: [
          {
            kind: "peak",
            name: "Etape",
            date: "2027-03-01",
            targetFitness: 90,
          },
          {
            kind: "base",
            name: "Winter base",
            start: "2026-12-01",
            end: "2027-01-31",
          },
          {
            kind: "raceSeason",
            name: "Summer",
            start: "2027-06-01",
            end: "2027-08-31",
          },
          { kind: "peak", name: "Club 10", date: "2027-05-01" },
        ],
      },
      at: 1,
    },
    spotifyTokens: { value: "SECRET-spotify", at: 1 },
  });
  assert.deepEqual(a.body?.result?.structuredContent, {
    today: "2026-12-30",
    holdFitness: 70,
    goals: [
      { kind: "peak", name: "Etape", date: "2027-03-01", targetFitness: 90 },
      {
        kind: "base",
        name: "Winter base",
        start: "2026-12-01",
        end: "2027-01-31",
      },
      {
        kind: "raceSeason",
        name: "Summer",
        start: "2027-06-01",
        end: "2027-08-31",
      },
      {
        kind: "peak",
        name: "Club 10",
        date: "2027-05-01",
        targetFitness: null,
      },
    ],
    phase: "base",
    phaseReason: "Base: Winter base",
  });
  assert.deepEqual(seasonAsked, ["u1"]);
  assert.ok(!a.text.includes("SECRET"));
});

test("2326-S2 get_season_plan with no usable plan says so", async () => {
  const a = await callSeason({
    seasonPlan: { value: { holdFitness: 70, goals: [] }, at: 1 },
  });
  assert.deepEqual(a.body?.result?.structuredContent, {
    today: "2026-12-30",
    holdFitness: 70,
    goals: [],
    phase: "hold",
    phaseReason: "Hold: keeping Fitness near 70",
  });
  for (const stored of [
    {},
    { seasonPlan: { value: null, at: 1 } },
    {
      seasonPlan: {
        value: {
          holdFitness: 70,
          goals: [{ kind: "peak", date: "2027-03-01" }],
        },
        at: 1,
      },
    },
  ]) {
    const b = await callSeason(stored);
    assert.deepEqual(b.body?.result?.structuredContent, noPlan);
  }
});

test("2326-S3 the season tool is listed, fails closed and is wired in the worker", async () => {
  const l = await seasonAsk({}, "tools/list", {});
  assert.deepEqual(l.body?.result?.tools, [
    {
      name: "get_season_plan",
      description:
        "The signed-in Rider's season plan: the Fitness they hold, each goal with its kind, name, dates and target Fitness, and today's phase with btc's reason for it.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const e = await callSeason("boom");
  assert.equal(e.status, 200);
  assert.deepEqual(e.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes("seasonTools(neonRideSettingsDb(databaseUrl),()=>Date.now())"),
  );
});

const evNow = () => Date.UTC(2026, 11, 30, 12);
const evRide = (
  id: string,
  startedAt: number,
  outdoor: boolean,
  hasPower: boolean,
  powerBands: object,
): RideResult =>
  JSON.parse(
    JSON.stringify({
      id,
      startedAt,
      outdoor,
      hasPower,
      powerBands,
      bests: [],
      samples: [],
      heartRateBands: {},
    }),
  );
const evHeld = (): Record<string, RideResult[]> => ({
  u1: [
    evRide("k", Date.UTC(2026, 11, 29, 8), false, true, { "200": 1200 }),
    evRide("a", Date.UTC(2026, 9, 7, 23, 59), false, true, { "300": 900 }),
    evRide("c", Date.UTC(2026, 11, 19, 8), false, true, {
      "100": 3000,
      "160": 1200,
    }),
    evRide("j", Date.UTC(2026, 11, 26, 8), false, true, { "100": 1200 }),
    evRide("b", Date.UTC(2026, 9, 8, 0, 0), false, true, { "100": 600 }),
    evRide("e", Date.UTC(2026, 11, 21, 8), true, false, {}),
    evRide("d", Date.UTC(2026, 11, 20, 8), false, true, {
      "100": 600,
      "220": 480,
    }),
    evRide("f", Date.UTC(2026, 11, 22, 8), false, true, {
      "100": 1800,
      "160": 670,
      "220": 470,
    }),
    evRide("g", Date.UTC(2026, 11, 23, 8), false, true, { "300": 600 }),
    evRide("h", Date.UTC(2026, 11, 24, 7), false, true, { "100": 3600 }),
    evRide("i", Date.UTC(2026, 11, 24, 18), true, true, { "180": 1500 }),
  ],
  u2: [
    evRide("SECRET-u2", Date.UTC(2026, 11, 29, 8), false, true, {
      "300": 9999,
    }),
  ],
});
const evRows = (): Record<string, DailyFitnessRow[]> => {
  const row = (day: string, load: number): DailyFitnessRow => ({
    day,
    load,
    rideCount: 1,
    durationSeconds: 3600,
    distanceMeters: 0,
    fitness: 50,
    fatigue: 50,
    form: 0,
  });
  return {
    u1: [
      row("2026-12-19", 50.4),
      row("2026-12-20", 40),
      row("2026-12-22", 30),
      row("2026-12-23", 70),
      row("2026-12-24", 30.6),
      row("2026-12-29", 60),
    ],
  };
};
const evAsk = async (
  o: {
    held?: Record<string, RideResult[]>;
    rows?: Record<string, DailyFitnessRow[]>;
    settings?: Record<string, { value: unknown; at: number }>;
    boom?: boolean;
  },
  method: string,
  params: unknown,
  id = 1,
) => {
  const dailyAsked: unknown[] = [];
  const resultsAsked: unknown[] = [];
  const held = o.held ?? evHeld();
  const rows = o.rows ?? evRows();
  const daily = {
    async range(userId: string, from: string, to: string) {
      dailyAsked.push([userId, from, to]);
      return (rows[userId] ?? []).filter((r) => r.day >= from && r.day <= to);
    },
  };
  const results = {
    async listResults(userId: string, parts?: unknown) {
      if (o.boom) throw new Error("SECRET-db");
      resultsAsked.push([userId, parts]);
      return held[userId] ?? [];
    },
  };
  const settings = {
    async allSettings() {
      return (
        o.settings ?? {
          ftp: { value: 200, at: 1 },
          spotifyTokens: { value: "SECRET-spotify", at: 1 },
        }
      );
    },
  };
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools: evidence?.evidenceTools(results, daily, settings, evNow) ?? [],
    },
  );
  const text = (await r?.text()) ?? "";
  return {
    status: r?.status,
    text,
    body: JSON.parse(text || "null"),
    dailyAsked,
    resultsAsked,
  };
};
const evCall = { name: "get_training_evidence", arguments: {} };

test("2332-S1 get_training_evidence marks each Ride of the last 12 weeks", async () => {
  const r = await evAsk({}, "tools/call", evCall);
  const sc = r.body?.result?.structuredContent;
  const ride = (
    id: string,
    day: string,
    outdoor: boolean,
    mark: string,
    a: number | null,
    b: number | null,
  ) => ({
    id,
    day,
    outdoor,
    mark,
    minutesZones3to7: a,
    minutesZones5to7: b,
  });
  assert.deepEqual(sc?.rides, [
    ride("b", "2026-10-08", false, "easy", 0, 0),
    ride("c", "2026-12-19", false, "hard", 20, 0),
    ride("d", "2026-12-20", false, "hard", 8, 8),
    ride("e", "2026-12-21", true, "unknown", null, null),
    ride("f", "2026-12-22", false, "easy", 19, 7),
    ride("g", "2026-12-23", false, "hard", 10, 10),
    ride("h", "2026-12-24", false, "easy", 0, 0),
    ride("i", "2026-12-24", true, "hard", 25, 0),
    ride("j", "2026-12-26", false, "easy", 0, 0),
    ride("k", "2026-12-29", false, "hard", 20, 0),
  ]);
  assert.equal(sc?.today, "2026-12-30");
  assert.equal(sc?.from, "2026-10-08");
  assert.equal(sc?.ftp, 200);
  assert.deepEqual(r.resultsAsked, [
    ["u1", { samples: false, drift: false, only: "bands" }],
  ]);
  assert.ok(!r.text.includes("SECRET"));
});

test("2332-S2 get_training_evidence gives runs of hard days and days off", async () => {
  const r = await evAsk({}, "tools/call", evCall);
  const sc = r.body?.result?.structuredContent;
  assert.deepEqual(sc?.hardRuns, [
    {
      from: "2026-12-19",
      to: "2026-12-20",
      days: 2,
      load: 90,
      dayAfter: "unknown",
    },
    {
      from: "2026-12-23",
      to: "2026-12-24",
      days: 2,
      load: 101,
      dayAfter: "rest",
    },
    { from: "2026-12-29", to: "2026-12-29", days: 1, load: 60, dayAfter: null },
  ]);
  assert.deepEqual(sc?.rest, {
    lastDayOff: "2026-12-28",
    daysSinceDayOff: 2,
    longestDaysWithoutDayOff: 6,
  });
  assert.deepEqual(r.dailyAsked, [["u1", "2026-10-08", "2026-12-30"]]);
});

test("2332-S3 get_training_evidence needs an FTP and copes with no Rides", async () => {
  const a = await evAsk({ settings: {} }, "tools/call", evCall);
  assert.deepEqual(a.body?.result, {
    content: [
      {
        type: "text",
        text: "Set an FTP in btc first: zones are worked out from it.",
      },
    ],
    isError: true,
  });
  const b = await evAsk(
    { held: { u1: [] }, rows: { u1: [] } },
    "tools/call",
    evCall,
  );
  const sc = b.body?.result?.structuredContent;
  assert.deepEqual(sc?.rides, []);
  assert.deepEqual(sc?.hardRuns, []);
  assert.deepEqual(sc?.rest, {
    lastDayOff: "2026-12-29",
    daysSinceDayOff: 1,
    longestDaysWithoutDayOff: 0,
  });
});

test("2332-S4 the evidence tool is listed, fails closed and is wired in the worker", async () => {
  const l = await evAsk({}, "tools/list", {});
  assert.deepEqual(l.body?.result?.tools, [
    {
      name: "get_training_evidence",
      description:
        "The signed-in Rider's evidence of how they train over the last 12 weeks (84 days up to today, UTC), at their FTP today: each Ride marked hard, easy or unknown with its minutes in Zones 3 to 7 and Zones 5 to 7 (hard is 20 minutes or more in Zones 3 to 7, or 8 minutes or more in Zones 5 to 7; a Ride without power is unknown), each run of hard days in a row with its days, load and what the Rider did the day after, and their days off.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const boom = await evAsk({ boom: true }, "tools/call", evCall, 9);
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "evidenceTools(neonRideResultsDb(databaseUrl),neonDailyFitnessDb(databaseUrl),neonRideSettingsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

const blDesc =
  "The signed-in Rider's training balance at their FTP today: for each hard indoor Ride of the last 12 weeks, the hard steps' power against target (under 95% falls short) with their average heart rate, steps skipped, stops and whether it ended early; load of the last 7 days against the weekly average of the 4 weeks before; the share of riding time in Zones 1 to 2, Zone 3 and Zones 4 to 7 over the last 4 weeks beside the target share for today's phase; Rides a week and planned Workouts done against planned over the last 4 weeks; and how many weeks of Rides this covers. Power against target alone never shows a Ride went well: the trainer holds the target in ERG mode, so read the heart rate beside it.";
const blRide = (
  id: string,
  d: number,
  outdoor: boolean,
  hasPower: boolean,
  powerBands: Record<string, number>,
) => evRide(id, Date.UTC(2026, 11, d, 8), outdoor, hasPower, powerBands);
const blLap = (
  stepIndex: number | null,
  sampleCount: number,
  p: number,
  t: number,
  hr: number,
  skipped = false,
  kind = "step",
) => ({
  kind,
  stepIndex,
  skipped,
  sampleCount,
  averagePower: p,
  averageTarget: t,
  averageHeartRate: hr,
});
const blAnalyses: Record<string, unknown> = {
  B: {
    hasPower: true,
    analysis: {
      ftp: 200,
      planned: { durationSeconds: 1800 },
      gaps: [{ reason: "rider", from: 1, startSecond: 900, seconds: 30 }],
      laps: [
        blLap(0, 600, 100, 100, 120),
        blLap(1, 300, 200, 220, 150),
        blLap(2, 300, 210, 220, 160),
        blLap(null, 300, 90, 90, 110, false, "cooldown"),
      ],
    },
  },
  C: {
    hasPower: true,
    analysis: {
      ftp: 200,
      planned: { durationSeconds: 3600 },
      gaps: [],
      laps: [blLap(0, 1500, 178, 180, 140), blLap(1, 60, 175, 180, 150, true)],
    },
  },
};
const blAsk = async (
  o: { plan?: unknown; settings?: Record<string, unknown>; boom?: boolean },
  method: string,
  params: unknown,
  id = 1,
) => {
  const analysisAsked: string[] = [];
  const balanceDailyAsked: unknown[] = [];
  const held = [
    blRide("A", 1, false, true, { "200": 1800 }),
    blRide("B", 10, false, true, { "100": 1200, "220": 600 }),
    blRide("C", 20, false, true, { "180": 1500 }),
    blRide("D", 22, true, true, { "180": 1500 }),
    blRide("E", 28, false, true, { "100": 3600 }),
    blRide("F", 29, false, false, {}),
  ];
  const rows = (
    [
      ["2026-12-01", 80],
      ["2026-12-10", 70],
      ["2026-12-20", 60],
      ["2026-12-22", 50],
      ["2026-12-24", 30],
      ["2026-12-28", 40],
      ["2026-12-29", 20],
    ] satisfies [string, number][]
  ).map(
    ([day, load]): DailyFitnessRow => ({
      day,
      load,
      rideCount: 1,
      durationSeconds: 3600,
      distanceMeters: 0,
      fitness: 50,
      fatigue: 50,
      form: 0,
    }),
  );
  const results = {
    async listResults() {
      if (o.boom) throw new Error("SECRET-db");
      return held;
    },
    async getAnalysis(_u: string, id: string) {
      analysisAsked.push(id);
      return JSON.parse(JSON.stringify(blAnalyses[id] ?? null));
    },
  };
  const daily = {
    async range(userId: string, from: string, to: string) {
      balanceDailyAsked.push([userId, from, to]);
      return rows.filter((r) => r.day >= from && r.day <= to);
    },
  };
  const plan = "plan" in o ? o.plan : { holdFitness: 70, goals: [] };
  const settings = {
    async allSettings() {
      return JSON.parse(
        JSON.stringify(
          o.settings ?? {
            ftp: { value: 200, at: 1 },
            ...(plan === undefined
              ? {}
              : { seasonPlan: { value: plan, at: 1 } }),
            spotifyTokens: { value: "SECRET-spotify", at: 1 },
          },
        ),
      );
    },
  };
  const p = (date: string, name: string, text = "") => ({
    date,
    name,
    text,
    load: 50,
    at: 1,
  });
  const plans = {
    async list() {
      return [
        p("2026-12-02", "Old", "SECRET-text"),
        p("2026-12-10", "Intervals"),
        p("2026-12-15", "Missed"),
        p("2026-12-20", "Tempo"),
        p("2026-12-30", "Today"),
        p("2027-01-02", "Later"),
      ];
    },
  };
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools:
        balance?.balanceTools(results, daily, settings, plans, evNow) ?? [],
    },
  );
  const text = (await r?.text()) ?? "";
  return {
    status: r?.status,
    text,
    body: JSON.parse(text || "null"),
    analysisAsked,
    balanceDailyAsked,
  };
};
const blCall = { name: "get_training_balance", arguments: {} };

test("2334-S1 get_training_balance reads hard indoor work against target", async () => {
  const r = await blAsk({}, "tools/call", blCall);
  assert.deepEqual(r.body?.result?.structuredContent?.hardWork, [
    {
      id: "B",
      day: "2026-12-10",
      hardSteps: 2,
      powerOfTarget: 93,
      heartRate: 155,
      fellShort: true,
      stepsSkipped: 0,
      stops: 1,
      endedEarly: false,
    },
    {
      id: "C",
      day: "2026-12-20",
      hardSteps: 1,
      powerOfTarget: 99,
      heartRate: 140,
      fellShort: false,
      stepsSkipped: 1,
      stops: 0,
      endedEarly: true,
    },
  ]);
  assert.equal(r.body?.result?.structuredContent?.hardWorkNotAnalysed, 1);
  assert.deepEqual([...r.analysisAsked].sort(), ["A", "B", "C"]);
  assert.ok(!r.text.includes("SECRET"));
});

test("2334-S2 get_training_balance gives load, zone share and turning up", async () => {
  const r = await blAsk({}, "tools/call", blCall);
  const s = r.body?.result?.structuredContent;
  assert.deepEqual(s?.load, {
    last7Days: 90,
    weeklyAverageBefore: 65,
    ratio: 1.38,
  });
  assert.deepEqual(s?.zoneShare, {
    from: "2026-12-03",
    phase: "hold",
    percent: { zones1to2: 57, zone3: 36, zones4to7: 7 },
    target: { zones1to2: 80, zone3: 10, zones4to7: 10 },
  });
  assert.deepEqual(s?.turningUp, {
    ridesPerWeek: 1.3,
    planned: 3,
    plannedDone: 2,
  });
  assert.equal(s?.weeksCovered, 5);
  assert.equal(s?.today, "2026-12-30");
  assert.deepEqual(r.balanceDailyAsked, [["u1", "2026-11-26", "2026-12-30"]]);
});

test("2334-S3 get_training_balance follows the season plan phase and needs an FTP", async () => {
  const a = await blAsk(
    {
      plan: {
        holdFitness: null,
        goals: [{ kind: "peak", name: "Etape", date: "2027-02-15" }],
      },
    },
    "tools/call",
    blCall,
  );
  const z = a.body?.result?.structuredContent?.zoneShare;
  assert.equal(z?.phase, "build");
  assert.deepEqual(z?.target, { zones1to2: 75, zone3: 10, zones4to7: 15 });
  const b = await blAsk({ plan: undefined }, "tools/call", blCall);
  const bz = b.body?.result?.structuredContent?.zoneShare;
  assert.equal(bz?.phase, null);
  assert.equal(bz?.target, null);
  const c = await blAsk({ settings: {} }, "tools/call", blCall);
  assert.deepEqual(c.body?.result, {
    content: [
      {
        type: "text",
        text: "Set an FTP in btc first: zones are worked out from it.",
      },
    ],
    isError: true,
  });
});

test("2334-S4 the balance tool is listed, fails closed and is wired in the worker", async () => {
  const l = await blAsk({}, "tools/list", {});
  assert.deepEqual(l.body?.result?.tools, [
    {
      name: "get_training_balance",
      description: blDesc,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const boom = await blAsk({ boom: true }, "tools/call", blCall, 9);
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "balanceTools(neonRideResultsDb(databaseUrl),neonDailyFitnessDb(databaseUrl),neonRideSettingsDb(databaseUrl),neonPlanRecordsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

const insights = await import("./mcpInsights.js").catch(() => undefined);
type InsightArgs = Parameters<NonNullable<typeof insights>["trainingInsights"]>;
const insEvidence = (
  lastDayOff: string | null,
  since: number | null,
  longest: number,
) => ({
  rest: {
    lastDayOff,
    daysSinceDayOff: since,
    longestDaysWithoutDayOff: longest,
  },
});
const insTarget = { zones1to2: 80, zone3: 10, zones4to7: 10 };
const insCalm = (): InsightArgs => [
  insEvidence("2026-12-21", 9, 9),
  {
    weeksCovered: 12,
    hardWork: [
      { id: "x1", powerOfTarget: 96, fellShort: false },
      { id: "x2", powerOfTarget: 92, fellShort: true },
      { id: "x3", powerOfTarget: 97, fellShort: false },
    ],
    load: { last7Days: 447, weeklyAverageBefore: 300, ratio: 1.49 },
    zoneShare: {
      phase: "hold",
      percent: { zones1to2: 71, zone3: 19, zones4to7: 10 },
      target: insTarget,
    },
  },
  { fitness: 70, holdFitness: 70 },
];
const run = (a: InsightArgs) => {
  if (typeof insights?.trainingInsights !== "function") return undefined;
  return insights.trainingInsights(...a);
};

test("2336-S1 trainingInsights gives the most important insights first", () => {
  const out = run([
    insEvidence("2026-12-18", 12, 11),
    {
      weeksCovered: 12,
      hardWork: [
        { id: "x0", powerOfTarget: 99, fellShort: false },
        { id: "x1", powerOfTarget: 96, fellShort: false },
        { id: "x2", powerOfTarget: 92, fellShort: true },
        { id: "x3", powerOfTarget: 90, fellShort: true },
      ],
      load: { last7Days: 450, weeklyAverageBefore: 300, ratio: 1.5 },
      zoneShare: {
        phase: "hold",
        percent: { zones1to2: 55, zone3: 30, zones4to7: 15 },
        target: insTarget,
      },
    },
    { fitness: 64, holdFitness: 70 },
  ]);
  assert.deepEqual(
    out?.map((i) => i.kind),
    [
      "load-rising",
      "hard-falling-short",
      "no-day-off",
      "fitness-low",
      "easy-too-hard",
    ],
  );
  assert.deepEqual(out?.[0], {
    kind: "load-rising",
    sentence:
      "Your load in the last 7 days is 450, 1.5 times your weekly average of 300 in the 4 weeks before.",
    numbers: { last7Days: 450, weeklyAverageBefore: 300, ratio: 1.5 },
    why: "Load rising by half or more in one week raises the risk of illness, injury and hard days that fall short.",
    sure: "high",
  });
  assert.deepEqual(out?.[1], {
    kind: "hard-falling-short",
    sentence:
      "2 of your last 3 hard indoor Rides fell short of target; the lowest was 90% of target.",
    numbers: { fellShort: 2, of: 3, lowestPowerOfTarget: 90 },
    why: "Falling short on hard days is a sign of fatigue, and rest usually helps more than more hard work. Power against target alone never shows a Ride went well, because the trainer holds the target in ERG mode: read the heart rate beside it.",
    sure: "high",
  });
});

test("2336-S2 trainingInsights says nothing when nothing stands out", () => {
  assert.deepEqual(run(insCalm()), []);
  assert.deepEqual(
    run([
      insEvidence(null, null, 0),
      {
        weeksCovered: 0,
        hardWork: [],
        load: { last7Days: 0, weeklyAverageBefore: 0, ratio: null },
        zoneShare: {
          phase: null,
          percent: { zones1to2: null, zone3: null, zones4to7: null },
          target: null,
        },
      },
      { fitness: null, holdFitness: null },
    ]),
    [],
  );
});

test("2336-S3 trainingInsights gives zone shares far from target, low sure under 4 weeks", () => {
  const a = insCalm();
  a[1] = {
    ...a[1],
    weeksCovered: 3,
    zoneShare: {
      ...a[1].zoneShare,
      percent: { zones1to2: 55, zone3: 15, zones4to7: 30 },
    },
  };
  const why =
    "The target share is a starting point for your phase; far from it, your mix of easy and hard riding may not fit what you are training for.";
  assert.deepEqual(run(a), [
    {
      kind: "zone-share",
      sentence:
        "55% of your riding in the last 4 weeks was in Zones 1 to 2, against a target of 80% for hold.",
      numbers: { percent: 55, target: 80 },
      why,
      sure: "low",
    },
    {
      kind: "zone-share",
      sentence:
        "30% of your riding in the last 4 weeks was in Zones 4 to 7, against a target of 10% for hold.",
      numbers: { percent: 30, target: 10 },
      why,
      sure: "low",
    },
  ]);
});

const INS_READ_THIS =
  "These insights come from btc's fixed rules on the Rider's own numbers, not from AI, most important first; sure is low under 4 weeks of Rides. Power against target alone never shows a hard Ride went well: the trainer holds the target in ERG mode, so read the heart rate beside it. Target zone shares are starting points for the phase, not rules. A day off is normal and never a failure. This is a training opinion, not medical advice.";
const insNow = () => Date.UTC(2026, 11, 30, 12);
const insAsk = async (
  o: {
    settings?: Settings;
    boom?: boolean;
    plan?: unknown;
    balance?: boolean;
  },
  method: string,
  params: unknown,
  id = 1,
) => {
  const results = {
    async listResults() {
      if (o.boom) throw new Error("SECRET-db");
      return [];
    },
    async getAnalysis() {
      return null;
    },
  };
  const daily = {
    async range() {
      return [];
    },
    async before() {
      return null;
    },
  };
  const settings = {
    async allSettings() {
      return (
        o.settings ?? {
          ftp: { value: 200, at: 1 },
          ...(o.plan === undefined
            ? {}
            : { seasonPlan: { value: o.plan, at: 1 } }),
        }
      );
    },
  };
  const plans = {
    async list() {
      return [];
    },
  };
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const tools =
    (await import("./mcpInsights.js").catch(() => undefined))?.insightsTools(
      results,
      daily,
      settings,
      plans,
      insNow,
    ) ?? [];
  const bal =
    balance?.balanceTools(results, daily, settings, plans, insNow) ?? [];
  const r = await mcp?.handleMcp(
    post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
    {
      verify,
      tools: o.balance ? bal : tools,
    },
  );
  const text = (await r?.text()) ?? "";
  return { status: r?.status, body: JSON.parse(text || "null") };
};

test("2336-S4 the insights tool is listed, fails closed and is wired in the worker", async () => {
  const l = await insAsk({}, "tools/list", {});
  assert.deepEqual(l.body?.result?.tools, [
    {
      name: "get_training_insights",
      description:
        "Up to five plain-sentence insights about the signed-in Rider's training, worked out by btc's fixed rules with no AI, most important first: each with the numbers behind it, why it matters and how sure btc is (low under 4 weeks of Rides). The numbers come from get_training_evidence and get_training_balance. With nothing worth saying, it says so.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const call = { name: "get_training_insights", arguments: {} };
  const ok = await insAsk({ plan: undefined }, "tools/call", call);
  assert.deepEqual(ok.body?.result?.structuredContent, {
    today: "2026-12-30",
    readThis: INS_READ_THIS,
    insights: [],
    message: "Nothing stands out in the last 12 weeks.",
  });
  const noFtp = await insAsk({ settings: {} }, "tools/call", call);
  assert.deepEqual(noFtp.body?.result, {
    content: [
      {
        type: "text",
        text: "Set an FTP in btc first: zones are worked out from it.",
      },
    ],
    isError: true,
  });
  const boom = await insAsk({ boom: true }, "tools/call", call, 9);
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "insightsTools(neonRideResultsDb(databaseUrl),neonDailyFitnessDb(databaseUrl),neonRideSettingsDb(databaseUrl),neonPlanRecordsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

test("2336-S5 the phase target shares are the owner's", async () => {
  const shareOf = async (goals: unknown[]) => {
    const r = await insAsk(
      { plan: { holdFitness: null, goals }, balance: true },
      "tools/call",
      { name: "get_training_balance", arguments: {} },
    );
    return r.body?.result?.structuredContent?.zoneShare;
  };
  const a = await shareOf([
    { kind: "base", name: "Winter", start: "2026-12-01", end: "2027-01-31" },
  ]);
  const b = await shareOf([
    { kind: "peak", name: "Club 10", date: "2027-01-05" },
  ]);
  const c = await shareOf([
    {
      kind: "raceSeason",
      name: "Winter series",
      start: "2026-12-01",
      end: "2027-02-28",
    },
  ]);
  assert.deepEqual(
    [a?.phase, a?.target],
    ["base", { zones1to2: 80, zone3: 15, zones4to7: 5 }],
  );
  assert.deepEqual(
    [b?.phase, b?.target],
    ["peak", { zones1to2: 80, zone3: 5, zones4to7: 15 }],
  );
  assert.deepEqual(
    [c?.phase, c?.target],
    ["race season", { zones1to2: 80, zone3: 5, zones4to7: 15 }],
  );
});

const trainingProfileMod = await import("./mcpTrainingProfile.js").catch(
  () => undefined,
);
const tpEvidence = {
  hardRuns: [
    {
      from: "2026-12-01",
      to: "2026-12-03",
      days: 3,
      load: 240,
      dayAfter: "rest" as const,
    },
    {
      from: "2026-12-10",
      to: "2026-12-11",
      days: 2,
      load: 150,
      dayAfter: "easy" as const,
    },
    {
      from: "2026-12-20",
      to: "2026-12-23",
      days: 4,
      load: 330,
      dayAfter: "rest" as const,
    },
  ],
  rest: {
    lastDayOff: "2026-12-26",
    daysSinceDayOff: 4,
    longestDaysWithoutDayOff: 8,
  },
};
const tpBalance = {
  weeksCovered: 12,
  hardWork: [
    { day: "2026-12-02", fellShort: false },
    { day: "2026-12-11", fellShort: false },
    { day: "2026-12-22", fellShort: true },
  ],
  turningUp: { ridesPerWeek: 4.5, planned: 6, plannedDone: 5 },
};
const tpFit = (today: number, ago: number, fat: number, fatAgo: number) => ({
  today,
  fourWeeksAgo: ago,
  fatigueToday: fat,
  fatigueWeekAgo: fatAgo,
});
const tpRun = (
  plan: Parameters<
    NonNullable<typeof trainingProfileMod>["trainingProfile"]
  >[2],
  fitness: ReturnType<typeof tpFit>,
  balance: typeof tpBalance = tpBalance,
) =>
  typeof trainingProfileMod?.trainingProfile === "function"
    ? trainingProfileMod.trainingProfile(
        tpEvidence,
        balance,
        plan,
        fitness,
        "2026-12-30",
      )
    : undefined;

test("2338-S1 trainingProfile gives six lines each saying what it is based on", () => {
  assert.deepEqual(
    tpRun(
      {
        holdFitness: 70,
        goals: [
          { kind: "peak", name: "Old race", date: "2026-11-01" },
          { kind: "peak", name: "Etape", date: "2027-03-01" },
        ],
      },
      tpFit(64, 63, 60, 70),
    ),
    [
      {
        topic: "how",
        text: "Working towards Etape on 2027-03-01.",
        basedOn: "The season plan's next event.",
      },
      {
        topic: "range",
        text: "Fitness range 60 to 80; Fitness today 64.",
        basedOn:
          "The Fitness to hold in the season plan (10 either side), and btc's Fitness for today.",
      },
      {
        topic: "now",
        text: "A top-up build: Fitness is in the lower half of the range.",
        basedOn:
          "Fitness today and 4 weeks ago, Fatigue today and a week ago, and the last 3 hard indoor Rides.",
      },
      {
        topic: "hardDays",
        text: "Has completed up to 3 hard days in a row well.",
        basedOn:
          "3 runs of hard days in the last 12 weeks; a run counts as done well when no hard indoor Ride in it fell short of target.",
      },
      {
        topic: "rhythm",
        text: "Rides 4.5 times a week and did 5 of 6 planned Workouts; 4 days since the last day off, and the longest stretch without one was 8 days.",
        basedOn:
          "Rides and plans of the last 4 weeks, and days off in the last 12 weeks.",
      },
      {
        topic: "history",
        text: "12 weeks of Rides.",
        basedOn: "The oldest Ride in the last 12 weeks.",
      },
    ],
  );
});

test("2338-S2 trainingProfile says what the Rider is doing now from the evidence", () => {
  const plan = { holdFitness: 70, goals: [] };
  const line = (l: ReturnType<typeof tpRun>, t: string) =>
    l?.find((x) => x.topic === t)?.text;
  const a = tpRun(plan, tpFit(82, 80, 60, 70));
  assert.equal(
    line(a, "how"),
    "Holds Fitness near 70 all year, with no event ahead.",
  );
  assert.equal(line(a, "now"), "Time to ease off: Fitness is above the range.");
  const shortBal = {
    ...tpBalance,
    hardWork: [
      { day: "2026-12-11", fellShort: false },
      { day: "2026-12-20", fellShort: true },
      { day: "2026-12-22", fellShort: true },
    ],
  };
  assert.equal(
    line(tpRun(plan, tpFit(72, 72, 75, 70), shortBal), "now"),
    "Time to ease off: Fatigue is climbing and hard days are falling short.",
  );
  assert.equal(
    line(tpRun(plan, tpFit(74, 70, 60, 70)), "now"),
    "A top-up build: Fitness rose from 70 to 74 over the last 4 weeks.",
  );
  assert.equal(
    line(tpRun(plan, tpFit(72, 71, 60, 70)), "now"),
    "Holding: Fitness is steady inside the range.",
  );
});

test("2338-S3 trainingProfile says what is missing for a new Rider", () => {
  const out =
    typeof trainingProfileMod?.trainingProfile === "function"
      ? trainingProfileMod.trainingProfile(
          {
            hardRuns: [],
            rest: {
              lastDayOff: "2026-12-29",
              daysSinceDayOff: 1,
              longestDaysWithoutDayOff: 3,
            },
          },
          {
            weeksCovered: 1,
            hardWork: [],
            turningUp: { ridesPerWeek: 0.8, planned: 0, plannedDone: 0 },
          },
          null,
          {
            today: null,
            fourWeeksAgo: null,
            fatigueToday: null,
            fatigueWeekAgo: null,
          },
          "2026-12-30",
        )
      : undefined;
  assert.deepEqual(
    out?.map((l) => l.text),
    [
      "No season plan in btc: ask what the Rider is training for.",
      "No Fitness range: the season plan sets no Fitness to hold.",
      "Not worked out: there is no Fitness to hold to compare with.",
      "No run of hard days done well in the last 12 weeks: start at 1.",
      "Rides 0.8 times a week and did 0 of 0 planned Workouts; 1 days since the last day off, and the longest stretch without one was 3 days.",
      "1 weeks of Rides: a new Rider, so give one small time target at a time, never load.",
    ],
  );
});

test("2338-S4 the training profile tool is listed, fails closed and is wired in the worker", async () => {
  const ask = async (
    o: { settings?: Settings; boom?: boolean },
    method: string,
    params: unknown,
    id = 1,
  ) => {
    const results = {
      async listResults() {
        if (o.boom) throw new Error("SECRET-db");
        return [];
      },
      async getAnalysis() {
        return null;
      },
    };
    const daily = {
      async range() {
        return [];
      },
      async before() {
        return null;
      },
    };
    const settings = {
      async allSettings() {
        return o.settings ?? { ftp: { value: 200, at: 1 } };
      },
    };
    const plans = {
      async list() {
        return [];
      },
    };
    const verify = async (t: string) =>
      t === "good" ? { userId: "u1" } : null;
    const r = await mcp?.handleMcp(
      post(JSON.stringify({ jsonrpc: "2.0", id, method, params }), "good"),
      {
        verify,
        tools:
          trainingProfileMod?.trainingProfileTools(
            results,
            daily,
            settings,
            plans,
            insNow,
          ) ?? [],
      },
    );
    const text = (await r?.text()) ?? "";
    return { status: r?.status, body: JSON.parse(text || "null") };
  };
  const l = await ask({}, "tools/list", {});
  assert.deepEqual(l.body?.result?.tools, [
    {
      name: "get_training_profile",
      description:
        "A short profile of how the signed-in Rider trains, worked out afresh by btc from their Rides and season plan each time: how they train, their Fitness range, what they are doing now, how many hard days in a row they have completed well, how often they ride and rest, and how much history it rests on. Each line says what it is based on.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const call = { name: "get_training_profile", arguments: {} };
  const ok = await ask({}, "tools/call", call);
  const sc = ok.body?.result?.structuredContent;
  assert.equal(sc?.today, "2026-12-30");
  assert.deepEqual(
    sc?.lines?.map((x: { text: string }) => x.text),
    [
      "No season plan in btc: ask what the Rider is training for.",
      "No Fitness range: the season plan sets no Fitness to hold.",
      "Not worked out: there is no Fitness to hold to compare with.",
      "No run of hard days done well in the last 12 weeks: start at 1.",
      "Rides 0 times a week and did 0 of 0 planned Workouts; 1 days since the last day off, and the longest stretch without one was 0 days.",
      "0 weeks of Rides: a new Rider, so give one small time target at a time, never load.",
    ],
  );
  const noFtp = await ask({ settings: {} }, "tools/call", call);
  assert.deepEqual(noFtp.body?.result, {
    content: [
      {
        type: "text",
        text: "Set an FTP in btc first: zones are worked out from it.",
      },
    ],
    isError: true,
  });
  const boom = await ask({ boom: true }, "tools/call", call, 9);
  assert.equal(boom.status, 200);
  assert.deepEqual(boom.body, {
    jsonrpc: "2.0",
    id: 9,
    error: { code: -32603, message: "Internal error" },
  });
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "trainingProfileTools(neonRideResultsDb(databaseUrl),neonDailyFitnessDb(databaseUrl),neonRideSettingsDb(databaseUrl),neonPlanRecordsDb(databaseUrl),()=>Date.now())",
    ),
  );
});

test("2340-S1 the coaching steps tool is listed and answers the steps", async () => {
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const ask = async (method: string, params: unknown) => {
    const r = await mcp?.handleMcp(
      post(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), "good"),
      { verify, tools: coaching?.coachingTools() ?? [] },
    );
    return JSON.parse((await r?.text()) ?? "null");
  };
  const l = await ask("tools/list", {});
  assert.deepEqual(l?.result?.tools, [
    {
      name: "get_coaching_steps",
      description:
        "btc's coaching steps for a balanced answer to what the Rider should do today: call this first whenever the Rider asks what to do today or how to train this week, and follow the steps. They say which btc tools to read and how to weigh them. They hold no Rider data.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  ]);
  const c = await ask("tools/call", {
    name: "get_coaching_steps",
    arguments: {},
  });
  assert.deepEqual(c?.result?.structuredContent, {
    steps: [
      "When the Rider asks what to do today, read get_training_profile, get_training_insights, get_training_evidence, get_training_balance and get_season_plan, list_planned_workouts for today and list_workouts.",
      "Give three insights, each with its number, then one recommendation, an easier option and a harder one, and what would change the advice. Rest is always a possible recommendation.",
      "Work out from the evidence whether this Rider overdoes it, never pushes, or is balanced. Hold back the first, give the second one clear hard session, and keep the third going. Tell the Rider what the numbers show, never a label.",
      "Work out how many hard days in a row the Rider can take from the runs they completed well, and their load. Start at 1, and raise it only on evidence, never because the Rider says so. Falling short on a hard day ends the run early. Falling short on two hard days running means rest.",
      "Suggest a full day off every 7 to 10 days.",
      "Ask how the Rider slept and how their legs feel. The answer can make the day easier, never harder than the evidence supports.",
      "Use sleep, recovery and food data from the Rider's other connections when they are there, and say what is missing when they are not. When they disagree with btc, say so and lean to the easier option.",
      "Pick today's activity from what is already planned first, then the saved Workouts, then a new idea. An easy outdoor Ride always counts.",
      "Many Riders hold their Fitness all year and never peak. For a Rider with a Fitness to hold and no event ahead, treat 10 either side of that number as their normal range, and never suggest periodisation, a taper or a peak. Work out what they are doing now from the evidence, not from a date: Fitness rising over the last 4 weeks, or in the lower half of the range, is a top-up build; steady inside the range is holding; above the range, or Fatigue climbing with hard days falling short, is time to ease off. A top-up build can come at any time of year. Use the target zone share for what they are doing now, and if the season plan says something else, say so and ask.",
      "The target shares of riding time (Zones 1 to 2 / Zone 3 / Zones 4 to 7: base 80/15/5, build 75/10/15, peak and race season 80/5/15, hold 80/10/10) are starting points, not rules.",
      "Be direct, give the reason, and leave the choice to the Rider.",
      "It is a training opinion, not medical advice. If the Rider mentions illness, injury or chest pain, stop suggesting training and tell them to rest or see a doctor.",
    ],
    newRider: [
      "A new Rider has under 2 weeks of Rides, or is back after 3 weeks or more off. Give one small time target at a time, never load.",
      "First Ride: 20 to 30 easy minutes.",
      "First week: 3 Rides and 90 minutes, with no hard day.",
      "Second week: 3 Rides and 2 hours; one can have a few short brisk efforts.",
      "Then an FTP test and the usual advice.",
      "Praise turning up. A missed day shrinks the target and is never called a failure.",
    ],
    noSeasonPlan: "With no season plan, ask what the Rider is training for.",
  });
});

test("2340-S2 the insights and profile carry their reading context and the worker lists the coaching tool", async () => {
  const results = {
    async listResults() {
      return [];
    },
    async getAnalysis() {
      return null;
    },
  };
  const daily = {
    async range() {
      return [];
    },
    async before() {
      return null;
    },
  };
  const settings = {
    async allSettings() {
      return { ftp: { value: 200, at: 1 } };
    },
  };
  const plans = {
    async list() {
      return [];
    },
  };
  const verify = async (t: string) => (t === "good" ? { userId: "u1" } : null);
  const call = async (tools: McpTool[], name: string) => {
    const r = await mcp?.handleMcp(
      post(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: {} },
        }),
        "good",
      ),
      { verify, tools },
    );
    return JSON.parse((await r?.text()) ?? "null");
  };
  const a = await call(
    insights?.insightsTools(results, daily, settings, plans, insNow) ?? [],
    "get_training_insights",
  );
  assert.equal(a?.result?.structuredContent?.readThis, INS_READ_THIS);
  const b = await call(
    trainingProfileMod?.trainingProfileTools(
      results,
      daily,
      settings,
      plans,
      insNow,
    ) ?? [],
    "get_training_profile",
  );
  assert.equal(
    b?.result?.structuredContent?.readThis,
    "This profile is worked out afresh from the Rider's Rides and season plan each time, and each line says what it rests on. Many Riders hold their Fitness all year within 10 either side of the Fitness they hold and never peak: for them never suggest periodisation, a taper or a peak. What the Rider is doing now comes from the evidence, never from a date; if the season plan's phase says otherwise, say so and ask. Hard days in a row are what the Rider has completed well, never what they say they can take. Never give the Rider a label for the kind of Rider they are.",
  );
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  ).replace(/\s+/g, "");
  assert.ok(src.includes("tools:[...coachingTools(),...rideTools("));
});

const R3 = {
  distanceMeters: 42100,
  averageSpeedKmPerHour: 28.1,
  caloriesKcalEstimate: 1068,
  climbMeters: null,
};
const NONE = {
  distanceMeters: null,
  averageSpeedKmPerHour: null,
  caloriesKcalEstimate: null,
  climbMeters: null,
};

test("2346-S1 list_rides gives each Ride's distance, average speed and calories", async () => {
  const w = world(base());
  const got = await call(w.store, 5, "list_rides", {
    from: "2026-12-01",
    to: "2026-12-03",
  });
  const sc = {
    rides: [
      {
        id: "r1",
        name: "Morning spin",
        startedAt: "2026-12-01T08:00:00.000Z",
        durationSeconds: 3600,
        load: 60,
        outdoor: false,
        ...NONE,
      },
      {
        id: "r3",
        name: "Hill loop",
        startedAt: "2026-12-03T18:00:00.000Z",
        durationSeconds: 5400,
        load: 95,
        outdoor: true,
        ...R3,
      },
    ],
    next: null,
  };
  assert.deepEqual(got.body.result.structuredContent, sc);
  assert.deepEqual(got.body.result.content, [
    { type: "text", text: JSON.stringify(sc) },
  ]);
  assert.deepEqual(w.calls, [
    ["u1", Date.UTC(2026, 11, 1), Date.UTC(2026, 11, 4)],
  ]);
});

test("2346-S2 get_ride_summary gives distance, average speed and calories", async () => {
  const w = world(base());
  const r3 = await call(w.store, 5, "get_ride_summary", { id: "r3" });
  assert.deepEqual(r3.body.result.structuredContent, {
    id: "r3",
    name: "Hill loop",
    startedAt: "2026-12-03T18:00:00.000Z",
    durationSeconds: 5400,
    load: 95,
    outdoor: true,
    ...R3,
    averagePower: 182,
    averageHeartRate: 141,
    powerGraph: [
      { percentOfFtp: 72, zone: 2 },
      { percentOfFtp: 105, zone: 4 },
    ],
  });
  const r1 = await call(w.store, 6, "get_ride_summary", { id: "r1" });
  assert.deepEqual(r1.body.result.structuredContent, {
    id: "r1",
    name: "Morning spin",
    startedAt: "2026-12-01T08:00:00.000Z",
    durationSeconds: 3600,
    load: 60,
    outdoor: false,
    ...NONE,
    averagePower: null,
    averageHeartRate: null,
    powerGraph: [],
  });
});

test("2346-S3 a figure btc does not have is null, never a made-up 0", async () => {
  const w = world({
    u1: [
      rec("q1", Date.UTC(2026, 11, 5, 8), {
        durationSeconds: 3600,
        summary: {
          outdoor: true,
          averagePower: null,
          averageHeartRate: null,
          distanceMeters: 30000,
          powerGraph: [],
        },
      }),
      rec("q2", Date.UTC(2026, 11, 6, 8), {
        durationSeconds: 0,
        summary: {
          outdoor: false,
          averagePower: 200,
          averageHeartRate: null,
          distanceMeters: 1000,
          powerGraph: [],
        },
      }),
    ],
  });
  const got = await call(w.store, 5, "list_rides", {
    from: "2026-12-05",
    to: "2026-12-06",
  });
  const [q1, q2] = got.body.result.structuredContent.rides;
  assert.deepEqual(
    [q1.distanceMeters, q1.averageSpeedKmPerHour, q1.caloriesKcalEstimate],
    [30000, 30, null],
  );
  assert.deepEqual(
    [q2.distanceMeters, q2.averageSpeedKmPerHour, q2.caloriesKcalEstimate],
    [1000, null, 0],
  );
});

test("2346-S4 tools/list describes the new figures", async () => {
  const w = world(base());
  const list = await rpc(w.store, 2, "tools/list");
  const d = (n: string) =>
    list.body.result.tools.find((t: { name: string }) => t.name === n)
      .description;
  assert.equal(
    d("list_rides"),
    "List the signed-in Rider's Rides that started between two days (UTC, both included), oldest first, 50 at a time, each with its distance in metres, average speed in km/h, calories and metres climbed. Calories are an estimate worked out from power. A figure btc does not have is null. Pass the answer's next as cursor for the next page.",
  );
  assert.equal(
    d("get_ride_summary"),
    "One of the signed-in Rider's Rides: name, start, duration, load, outdoor or not, distance in metres, average speed in km/h, calories, metres climbed, average power and heart rate, its power graph and, when it has them, its laps. Calories are an estimate worked out from power. A figure btc does not have is null.",
  );
});

test("2348-S4 an AI tool reads the metres climbed in the ride list and the Ride's summary", async () => {
  const data = base();
  data.u1.push(
    rec("c1", Date.UTC(2026, 11, 2, 18), {
      durationSeconds: 3600,
      summary: {
        outdoor: true,
        averagePower: 150,
        averageHeartRate: null,
        distanceMeters: 30000,
        climbMeters: 640,
        powerGraph: [],
      },
    }),
  );
  const w = world(data);
  const got = await call(w.store, 5, "list_rides", {
    from: "2026-12-01",
    to: "2026-12-03",
  });
  const climbs = Object.fromEntries(
    got.body.result.structuredContent.rides.map(
      (r: { id: string; climbMeters: unknown }) => [r.id, r.climbMeters],
    ),
  );
  assert.deepEqual(climbs, { r1: null, c1: 640, r3: null });
  const c1 = await call(w.store, 6, "get_ride_summary", { id: "c1" });
  assert.equal(c1.body.result.structuredContent.climbMeters, 640);
  for (const id of ["r1", "r3"]) {
    const x = await call(w.store, 7, "get_ride_summary", { id });
    assert.equal(x.body.result.structuredContent.climbMeters, null);
  }
});

const claudeId = "https://claude.ai/oauth/mcp-oauth-client-metadata";

const nameFetcher = (answer: () => Response | Promise<Response>) => {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = async (u: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(u), init });
    return answer();
  };
  return { asked, fetcher };
};

const claudeAnswer = () =>
  Response.json({
    client_id: claudeId,
    client_name: " Claude ",
    redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  });

test("2356-S1 a web-address tool is named by the name its address publishes", async () => {
  const calls: unknown[] = [];
  const list = async (q: { nameQuery: string }) => {
    calls.push(q);
    return { data: [] };
  };
  const { asked, fetcher } = nameFetcher(claudeAnswer);
  assert.equal(
    await auth?.clerkAppName?.("sk", list, fetcher)(claudeId),
    "Claude",
  );
  assert.equal(asked.length, 1);
  assert.equal(asked[0]?.url, claudeId);
  assert.deepEqual(asked[0]?.init?.headers, { Accept: "application/json" });
  assert.equal(calls.length, 0);
});

test("2356-S2 a web-address tool with no usable published name is named by its site", async () => {
  const list = async () => ({ data: [] });
  const answers: (() => Response)[] = [
    () => new Response("", { status: 404 }),
    () => new Response("not json", { status: 200 }),
    () => Response.json({ client_name: "" }),
    () => Response.json({ client_name: 42 }),
    () => Response.json({ client_name: "x".repeat(81) }),
    () => {
      throw new Error("down");
    },
  ];
  for (const answer of answers) {
    const { fetcher } = nameFetcher(answer);
    assert.equal(
      await auth?.clerkAppName?.("sk", list, fetcher)(claudeId),
      "claude.ai",
    );
  }
  const { fetcher } = nameFetcher(() => new Response("", { status: 404 }));
  assert.equal(
    await auth?.clerkAppName?.(
      "sk",
      list,
      fetcher,
    )("https://www.example.com/client.json"),
    "example.com",
  );
});

test("2356-S3 a tool connected before this change gets its name once and keeps it", async () => {
  const db = aiDb();
  assert.ok(db);
  await db.put("u1", { clientId: claudeId, name: "", lastUsedAt: 1000 });
  const { asked, fetcher } = nameFetcher(claudeAnswer);
  let t = 0;
  const allow = aiTools?.aiToolGate(
    db,
    auth?.clerkAppName?.("sk", async () => ({ data: [] }), fetcher) ??
      (async () => ""),
    () => t,
  );
  const verify = async () => ({ userId: "u1", clientId: claudeId });
  for (const at of [2000, 3000]) {
    t = at;
    const r = await mcp?.handleMcp(
      post('{"jsonrpc":"2.0","id":1,"method":"ping"}', "tok"),
      { verify, allow },
    );
    assert.equal(r?.status, 200);
  }
  assert.deepEqual(await db.list("u1"), [
    { clientId: claudeId, name: "Claude", lastUsedAt: 3000 },
  ]);
  assert.equal(asked.length, 1);
});

test("2382-S4 the worker gives the Ride stream tools the daily limit store", () => {
  const src = readFileSync(
    join(repo, "packages/server/cloud/cloudflare/worker.ts"),
    "utf8",
  )
    .replace(/\s+/g, "")
    .replace(/,\)/g, ")");
  assert.ok(
    src.includes(
      "streamTools(neonRideResultsDb(databaseUrl),neonRideRecordsDb(databaseUrl),neonAiDailyDb(databaseUrl),()=>Date.now())",
    ),
  );
});
