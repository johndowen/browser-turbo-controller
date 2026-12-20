import assert from "node:assert/strict";
import { test } from "node:test";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import meHandler from "../../api/me.js";
import recordsHandler from "../../api/records-rides.js";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "CREATE", rowCount: 0 });

const worker = (await import("./worker.js").catch(() => undefined))?.default;

const placeholder = "not-a-real-value";
type Env = Record<string, unknown>;
const assets = {
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === "/app.js") return new Response("asset-js");
    return new Response("index-html");
  },
};
const withSecrets: Env = {
  DATABASE_URL: "postgres://reader@localhost:1/btc",
  CLERK_SECRET_KEY: placeholder,
  RIDE_FILE_STORE: "neon",
  ASSETS: assets,
};

const call = async (path: string, env: Env, init?: RequestInit) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(
    new Request(`https://btc.example${path}`, init),
    env,
  );
  const text = await res.text();
  return { status: res.status, text };
};

const vercel = async (
  handler: (q: VercelRequest, s: VercelResponse) => Promise<void>,
  query: Record<string, string>,
  method = "GET",
  body?: unknown,
) => {
  const saved = { ...process.env };
  process.env.DATABASE_URL = "postgres://reader@localhost:1/btc";
  process.env.CLERK_SECRET_KEY = placeholder;
  const out = { status: 0, body: undefined as unknown };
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
  } finally {
    process.env = saved;
  }
  return out;
};

test("1134-S1 GET /api/me without Authorization answers 401 like api/me.ts", async () => {
  const expected = await vercel(meHandler, {});
  const got = await call("/api/me", withSecrets);
  assert.equal(expected.status, 401);
  assert.equal(got.status, 401);
  assert.deepEqual(JSON.parse(got.text), expected.body);
});

test("1134-S2 GET /api/records-rides without Authorization answers like api/records-rides.ts, query and POST body passed on", async () => {
  const expected = await vercel(recordsHandler, {});
  const got = await call("/api/records-rides", withSecrets);
  assert.equal(got.status, expected.status);
  assert.deepEqual(JSON.parse(got.text), expected.body);
  const withQuery = await call("/api/records-rides?id=a&since=5", withSecrets);
  const expectedQuery = await vercel(recordsHandler, { id: "a", since: "5" });
  assert.equal(withQuery.status, expectedQuery.status);
  assert.deepEqual(JSON.parse(withQuery.text), expectedQuery.body);
  const post = await call("/api/records-rides", withSecrets, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rides: [] }),
  });
  const expectedPost = await vercel(recordsHandler, {}, "POST", { rides: [] });
  assert.equal(post.status, expectedPost.status);
  assert.deepEqual(JSON.parse(post.text), expectedPost.body);
});

test("1134-S3 missing DATABASE_URL or CLERK_SECRET_KEY answers 503", async () => {
  for (const path of ["/api/me", "/api/records-rides"]) {
    for (const missing of ["DATABASE_URL", "CLERK_SECRET_KEY"]) {
      const env = { ...withSecrets };
      delete env[missing];
      const got = await call(path, env);
      assert.equal(got.status, 503);
      assert.deepEqual(JSON.parse(got.text), {
        error: "Accounts are not set up.",
      });
    }
  }
});

test("1134-S4 unknown /api/ names answer 404 JSON; other paths go to assets or index.html", async () => {
  const unknown = await call("/api/nothing-here", withSecrets);
  assert.equal(unknown.status, 404);
  assert.equal(typeof JSON.parse(unknown.text).error, "string");
  const asset = await call("/app.js", withSecrets);
  assert.equal(asset.text, "asset-js");
  const page = await call("/calendar", withSecrets);
  assert.equal(page.text, "index-html");
});

test("1628-S4 the records route answers 401 with x-db-read-bytes 0", async () => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(
    new Request("https://btc.example/api/records-rides"),
    withSecrets,
  );
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("x-db-read-bytes"), "0");
});

const unauthorisedRange = async (name: string) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(
    new Request(
      `https://btc.example/api/${name}?from=2026-12-01&to=2026-12-31`,
    ),
    withSecrets,
  );
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("x-db-read-bytes"), "0");
};

test("1630-S1 the calendar route answers 401 with x-db-read-bytes 0", async () => {
  await unauthorisedRange("calendar");
});

test("1630-S2 the fitness route answers 401 with x-db-read-bytes 0", async () => {
  await unauthorisedRange("fitness");
});

test("1630-S3 a records-rides answer logs its read bytes once", async () => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const lines: unknown[] = [];
  const original = console.log;
  console.log = (first: unknown) => {
    lines.push(first);
  };
  try {
    await worker.fetch(
      new Request("https://btc.example/api/records-rides"),
      withSecrets,
    );
  } finally {
    console.log = original;
  }
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(String(lines[0])), {
    answer: "/api/records-rides",
    method: "GET",
    status: 401,
    dbReadBytes: 0,
  });
});

for (const [n, name] of [
  [1, "plans"],
  [2, "workouts"],
] as const) {
  test(`1632-S${n} the records-${name} route answers 401 with x-db-read-bytes 0`, async () => {
    assert.ok(worker, "worker.ts exports a default Worker");
    const res = await worker.fetch(
      new Request(`https://btc.example/api/records-${name}`),
      withSecrets,
    );
    assert.equal(res.status, 401);
    assert.equal(res.headers.get("x-db-read-bytes"), "0");
  });
}

test("1632-S3 the records-settings answer reports and logs its read bytes once", async () => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const lines: unknown[] = [];
  const original = console.log;
  console.log = (first: unknown) => {
    lines.push(first);
  };
  let res: Response | undefined;
  try {
    res = await worker.fetch(
      new Request("https://btc.example/api/records-settings"),
      withSecrets,
    );
  } finally {
    console.log = original;
  }
  assert.equal(res?.status, 401);
  assert.equal(res?.headers.get("x-db-read-bytes"), "0");
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(String(lines[0])), {
    answer: "/api/records-settings",
    method: "GET",
    status: 401,
    dbReadBytes: 0,
  });
});

for (const [n, path, method] of [
  [1, "/api/me", "GET"],
  [2, "/api/account", "DELETE"],
] as const) {
  test(`1637-S${n} the ${path} answer reports and logs its read bytes once`, async () => {
    assert.ok(worker, "worker.ts exports a default Worker");
    const lines: unknown[] = [];
    const original = console.log;
    console.log = (first: unknown) => {
      lines.push(first);
    };
    let res: Response | undefined;
    try {
      res = await worker.fetch(
        new Request(`https://btc.example${path}`, { method }),
        withSecrets,
      );
    } finally {
      console.log = original;
    }
    assert.equal(res?.status, 401);
    assert.equal(res?.headers.get("x-db-read-bytes"), "0");
    assert.equal(lines.length, 1);
    assert.deepEqual(JSON.parse(String(lines[0])), {
      answer: path,
      method,
      status: 401,
      dbReadBytes: 0,
    });
  });
}
