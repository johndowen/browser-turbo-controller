import assert from "node:assert/strict";
import { test } from "node:test";

type Row = { value: string; expires: number };
const table = new Map<string, Row>();
const statements: string[] = [];
let clock = 1_000_000;
Date.now = () => clock;

globalThis.fetch = async (_input, init) => {
  const { query, params } = JSON.parse(String(init?.body)) as {
    query: string;
    params: unknown[];
  };
  statements.push(query.replace(/\s+/g, " ").trim());
  const ok = (rows: unknown[][], fields: { name: string }[] = []) =>
    Response.json({
      rows,
      fields: fields.map((f) => ({ ...f, dataTypeID: 25 })),
      command: "SELECT",
      rowCount: rows.length,
    });
  if (/from handshake_messages where key/.test(query)) {
    const row = table.get(String(params[0]));
    return row && row.expires > Number(params[1])
      ? ok([[row.value]], [{ name: "value" }])
      : ok([], [{ name: "value" }]);
  }
  if (/insert into handshake_messages/.test(query)) {
    table.set(String(params[0]), {
      value: String(params[1]),
      expires: Number(params[2]),
    });
    return ok([]);
  }
  if (/delete from handshake_messages where key/.test(query)) {
    table.delete(String(params[0]));
    return ok([]);
  }
  if (/delete from handshake_messages where expires_at/.test(query)) {
    for (const [k, r] of table)
      if (r.expires <= Number(params[0])) table.delete(k);
    return ok([]);
  }
  return ok([]);
};

const worker = (await import("./worker.js").catch(() => undefined))?.default;
const env = {
  DATABASE_URL: "postgres://reader@localhost:1/btc",
  RIDE_FILE_STORE: "neon",
  ASSETS: { fetch: async () => new Response("index-html") },
};
const KEY = "a".repeat(64);
const message = JSON.stringify({
  id: "one",
  description: { type: "offer", sdp: "v=0" },
});
const call = async (method: string, body?: string) => {
  assert.ok(worker, "worker.ts exports a default Worker");
  const res = await worker.fetch(
    new Request(`https://btc.example/api/handshake?key=${KEY}&slot=offer`, {
      method,
      body,
    }),
    env,
  );
  return { status: res.status, text: await res.text() };
};

test("1139-S1 a message put on one device is read on another within 60 seconds, then missing", async () => {
  table.clear();
  const put = await call("PUT", message);
  assert.equal(put.status, 204);
  clock += 59_000;
  const got = await call("GET");
  assert.equal(got.status, 200);
  assert.equal(got.text, message);
  clock += 2_000;
  const missing = await call("GET");
  assert.equal(missing.status, 204);
});
