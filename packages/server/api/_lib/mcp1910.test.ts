import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const mcp = await import("./mcp.js").catch(() => undefined);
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
