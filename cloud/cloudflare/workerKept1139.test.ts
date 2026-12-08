import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.fetch = async () =>
  Response.json({ rows: [], fields: [], command: "SELECT", rowCount: 0 });
const worker = (await import("./worker.js")).default;
const placeholder = "not-a-real-value";
const assets = { fetch: async () => new Response("index-html") };
const get = (path: string, env: Record<string, unknown>) =>
  worker.fetch(new Request(`https://btc.example${path}`), env as never);

test("1139-S5 earlier routes still answer as before", async () => {
  const set = {
    DATABASE_URL: "postgres://reader@localhost:1/btc",
    CLERK_SECRET_KEY: placeholder,
    RIDE_FILE_STORE: "neon",
    ASSETS: assets,
  };
  assert.equal((await get("/api/me", set)).status, 401);
  assert.equal((await get("/api/me", { ASSETS: assets })).status, 503);
  assert.equal((await get("/api/nope", set)).status, 404);
  assert.equal(await (await get("/", set)).text(), "index-html");
});
