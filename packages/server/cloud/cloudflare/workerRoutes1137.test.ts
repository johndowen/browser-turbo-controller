import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import accountHandler from "../../api/account.js";
import calendarHandler from "../../api/calendar.js";
import fitnessHandler from "../../api/fitness.js";
import plansHandler from "../../api/records-plans.js";
import settingsHandler from "../../api/records-settings.js";
import workoutsHandler from "../../api/records-workouts.js";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "CREATE", rowCount: 0 });

const worker = (await import("./worker.js").catch(() => undefined))?.default;

type Handler = (q: VercelRequest, s: VercelResponse) => Promise<void>;
type Env = Record<string, unknown>;
const routes: [string, Handler, Record<string, string>][] = [
  ["/api/account", accountHandler, {}],
  [
    "/api/calendar",
    calendarHandler,
    { from: "2026-01-01", to: "2026-01-31", tz: "UTC" },
  ],
  ["/api/fitness", fitnessHandler, { from: "2026-01-01", to: "2026-01-31" }],
  ["/api/records-plans", plansHandler, { id: "p1" }],
  ["/api/records-settings", settingsHandler, {}],
  ["/api/records-workouts", workoutsHandler, { id: "w1" }],
];
const placeholder = "not-a-real-value";
const withSecrets: Env = {
  DATABASE_URL: "postgres://reader@localhost:1/btc",
  CLERK_SECRET_KEY: placeholder,
  RIDE_FILE_STORE: "neon",
  ASSETS: { fetch: async () => new Response("index-html") },
};

const vercel = async (
  handler: Handler,
  env: Env,
  query: Record<string, string>,
  method = "GET",
  body?: unknown,
) => {
  const saved = { ...process.env };
  for (const k of [
    "DATABASE_URL",
    "CLERK_SECRET_KEY",
    "RIDE_FILE_STORE",
    "TOKEN_KEYS",
  ]) {
    delete process.env[k];
    if (typeof env[k] === "string") process.env[k] = env[k];
  }
  const out = { status: 0, body: undefined as unknown, threw: false };
  const res = {
    status(s: number) {
      out.status = s;
      return this;
    },
    json(b: unknown) {
      out.body = b;
    },
  };
  try {
    await handler(
      { method, headers: {}, query, body } as unknown as VercelRequest,
      res as unknown as VercelResponse,
    );
  } catch {
    out.threw = true;
  } finally {
    process.env = saved;
  }
  return out;
};

const call = async (path: string, env: Env, init?: RequestInit) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  try {
    const res = await worker.fetch(
      new Request(`https://btc.example${path}`, init),
      env,
    );
    const text = await res.text();
    return {
      status: res.status,
      body: text ? JSON.parse(text) : undefined,
      threw: false,
    };
  } catch {
    return { status: 0, body: undefined, threw: true };
  }
};

const qs = (q: Record<string, string>) => {
  const s = new URLSearchParams(q).toString();
  return s ? `?${s}` : "";
};

test("1137-S1 each route answers like the Vercel function, query and body passed on", async () => {
  for (const [path, handler, query] of routes) {
    for (const q of [{}, query]) {
      const expected = await vercel(handler, withSecrets, q);
      const got = await call(path + qs(q), withSecrets);
      assert.equal(got.status, expected.status, path);
      assert.notEqual(got.status, 404, path);
      assert.deepEqual(got.body, expected.body, path);
    }
    const body = { items: [] };
    const expected = await vercel(handler, withSecrets, query, "POST", body);
    const got = await call(path + qs(query), withSecrets, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(got.status, expected.status, path);
    assert.notEqual(got.status, 404, path);
    assert.deepEqual(got.body, expected.body, path);
  }
});

test("1137-S2 missing DATABASE_URL or CLERK_SECRET_KEY answers like the Vercel function", async () => {
  for (const [path, handler] of routes) {
    for (const missing of ["DATABASE_URL", "CLERK_SECRET_KEY"]) {
      const env = { ...withSecrets };
      delete env[missing];
      const expected = await vercel(handler, env, {});
      const got = await call(path, env);
      assert.equal(expected.status, 503);
      assert.equal(got.status, expected.status, path);
      assert.deepEqual(got.body, expected.body, path);
    }
  }
});

test("1137-S3 /api/records-settings gets token encryption from TOKEN_KEYS only when set", async () => {
  const bad = { ...withSecrets, TOKEN_KEYS: "not-a-keyring" };
  const expected = await vercel(settingsHandler, bad, {});
  assert.equal(expected.threw, true);
  const got = await call("/api/records-settings", bad);
  assert.equal(got.threw, true);
  const plain = await call("/api/records-settings", withSecrets);
  assert.equal(plain.threw, false);
  assert.equal(
    plain.status,
    (await vercel(settingsHandler, withSecrets, {})).status,
  );
});

test("1137-S4 cloudflare-test.yml puts TOKEN_KEYS from the GitHub secret", () => {
  const yml = readFileSync(
    new URL(
      "../../../../.github/workflows/cloudflare-test.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(yml, /wrangler secret put TOKEN_KEYS/);
  assert.match(yml, /TOKEN_KEYS: \$\{\{ secrets\.TOKEN_KEYS \}\}/);
});

test("1137-S5 /api/me, /api/records-rides, missing settings, unknown names and other paths still answer as before", async () => {
  assert.ok(worker, "worker.ts exports a default Worker");
  for (const path of ["/api/me", "/api/records-rides"]) {
    const signedOut = await call(path, withSecrets);
    assert.equal(signedOut.status, 401, path);
    for (const missing of ["DATABASE_URL", "CLERK_SECRET_KEY"]) {
      const env = { ...withSecrets };
      delete env[missing];
      const got = await call(path, env);
      assert.equal(got.status, 503, path);
      assert.deepEqual(got.body, { error: "Accounts are not set up." });
    }
  }
  const unknown = await call("/api/nothing-here", withSecrets);
  assert.equal(unknown.status, 404);
  assert.equal(typeof (unknown.body as { error: unknown }).error, "string");
  const res = await worker.fetch(
    new Request("https://btc.example/calendar"),
    withSecrets,
  );
  assert.equal(await res.text(), "index-html");
});
