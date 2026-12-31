import assert from "node:assert/strict";
import { test } from "node:test";

let calls = 0;
globalThis.fetch = async (
  input: string | URL | Request,
  init?: RequestInit,
) => {
  calls += 1;
  const url = new Request(input).url;
  if (url.endsWith("/oauth_applications/access_tokens/verify"))
    return Response.json({
      object: "clerk_idp_oauth_access_token",
      id: "t1",
      client_id: "c1",
      subject: "u1",
      scopes: [],
      revoked: false,
      expired: false,
      expiration: null,
      created_at: 0,
      updated_at: 0,
    });
  if (url.includes("/oauth_applications"))
    return Response.json({ data: [], total_count: 0 });
  const row = { rows: [], fields: [], command: "SELECT", rowCount: 0 };
  let body: { queries?: unknown[] } | undefined;
  try {
    body = JSON.parse(String(init?.body));
  } catch {
    body = undefined;
  }
  if (body && Array.isArray(body.queries))
    return Response.json({ results: body.queries.map(() => row) });
  return Response.json(row);
};

const worker = (await import("./worker.js").catch(() => undefined))?.default;

const env = {
  DATABASE_URL: "postgres://reader@db.example/btc",
  CLERK_SECRET_KEY: `sk_test_${"not-a-real-value"}`,
  ASSETS: { fetch: async () => new Response("index-html") },
};

const ask = async (body: unknown) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  calls = 0;
  const res = await worker.fetch(
    new Request("https://btc.example/api/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer good-2344",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    env,
  );
  const json: {
    result: { serverInfo: { name: string }; tools: { name: string }[] };
  } = await res.json();
  return { status: res.status, json, count: calls };
};

test("2344-S1 connecting makes at most 25 outside calls", async () => {
  const r = await ask({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {},
  });
  assert.ok(r.count <= 25, `initialize made ${r.count} calls`);
  assert.equal(r.status, 200);
  assert.equal(r.json.result.serverInfo.name, "btc");
});

const listed = async () => {
  const r = await ask({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  return r;
};

test("2344-S2 listing the tools makes at most 25 outside calls", async () => {
  const r = await listed();
  assert.ok(r.count <= 25, `tools/list made ${r.count} calls`);
  assert.equal(r.status, 200);
  const names = r.json.result.tools.map((t) => t.name);
  for (const n of [
    "get_coaching_steps",
    "get_training_insights",
    "get_training_profile",
    "get_training_balance",
  ])
    assert.ok(names.includes(n), `${n} is listed`);
});

test("2344-S3 every tool call makes at most 25 outside calls", async () => {
  const names = (await listed()).json.result.tools.map((t) => t.name);
  assert.ok(names.length > 0, "tools are listed");
  for (const name of names) {
    const r = await ask({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name, arguments: {} },
    });
    assert.ok(r.count <= 25, `${name} made ${r.count} calls`);
    assert.equal(r.status, 200, `${name} answered ${r.status}`);
  }
});
