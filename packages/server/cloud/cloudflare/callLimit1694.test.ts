import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "CREATE", rowCount: 0 });

const callLimiter = (await import("./callLimiter.js").catch(() => undefined))
  ?.callLimiter;
const worker = (await import("./worker.js").catch(() => undefined))?.default;

const placeholder = "not-a-real-value";

const limiter = () => {
  assert.ok(callLimiter, "callLimiter.ts exports callLimiter");
  return callLimiter();
};

test("1694-S1 the fifth call inside a minute is refused and a call after the minute is allowed", () => {
  const l = limiter();
  const path = "/api/records-rides?rideBests=1";
  const allowed = [1000, 1001, 1002, 1003, 1004].map(
    (now) => l.check("r1", path, 4, now).allowed,
  );
  assert.deepEqual(allowed, [true, true, true, true, false]);
  assert.equal(l.check("r1", path, 4, 61004).allowed, true);
});

test("1694-S2 another Rider is not held back", () => {
  const l = limiter();
  const path = "/api/calendar?from=2026-12-01&to=2026-12-31";
  const results = Array.from({ length: 11 }, (_, now) =>
    l.check("r1", path, 10, now),
  ).map((r) => r.allowed);
  assert.deepEqual(results, [...Array(10).fill(true), false]);
  assert.equal(l.check("r2", path, 10, 11).allowed, true);
});

test("1694-S3 one log line a minute while refusing", () => {
  const l = limiter();
  for (const now of [0, 1, 2, 3]) l.check("r1", "a", 4, now);
  const first = l.check("r1", "a", 4, 10);
  const second = l.check("r1", "a", 4, 20);
  assert.deepEqual(
    [first.allowed, first.log, second.allowed, second.log],
    [false, true, false, false],
  );
});

test("1694-S4 the fifth request is answered 429 before the route runs", async () => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const env = {
    DATABASE_URL: "postgres://reader@localhost:1/btc",
    CLERK_SECRET_KEY: placeholder,
    RIDE_FILE_STORE: "neon",
    ASSETS: { fetch: async () => new Response("x") },
  };
  const send = () =>
    worker.fetch(
      new Request("https://btc.example/api/records-rides?rideBests=1", {
        headers: { authorization: "Bearer limit-1694-s4" },
      }),
      env,
    );
  const answers = [];
  for (let i = 0; i < 5; i++) answers.push(await send());
  assert.equal(answers[3]?.status, 401);
  assert.equal(answers[3]?.headers.get("x-db-read-bytes"), "0");
  assert.equal(answers[4]?.status, 429);
  assert.deepEqual(await answers[4]?.json(), { error: "Too many requests" });
  assert.equal(answers[4]?.headers.get("x-db-read-bytes"), null);
});
