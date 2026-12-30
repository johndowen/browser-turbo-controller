import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { DailyFitnessRow } from "./dailyFitness.js";

const mcp = await import("./mcp.js").catch(() => undefined);
const rides = await import("./mcpRides.js").catch(() => undefined);
const streams = await import("./mcpStreams.js").catch(() => undefined);
const fitness = await import("./mcpFitness.js").catch(() => undefined);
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
    "- **A Rider's AI tool reaches btc only through the read-only MCP endpoint.**";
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
      },
      {
        id: "r3",
        name: "Hill loop",
        startedAt: "2026-12-03T18:00:00.000Z",
        durationSeconds: 5400,
        load: 95,
        outdoor: true,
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
    read("packages/server/cloud/cloudflare/worker.ts").includes(
      "rideTools(neonRideRecordsDb(databaseUrl))",
    ),
  );
  const line = read("CLAUDE.md")
    .split("\n")
    .find((l) =>
      l.startsWith(
        "- **A Rider's AI tool reaches btc only through the read-only MCP endpoint.**",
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
        ...(streams?.streamTools(results, w.store) ?? []),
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
      "streamTools(neonRideResultsDb(databaseUrl),neonRideRecordsDb(databaseUrl))",
    ),
  );
  assert.ok(src.includes("rideTools(neonRideRecordsDb(databaseUrl))"));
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
