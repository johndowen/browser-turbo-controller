import assert from "node:assert/strict";
import { test } from "node:test";
import { neonMessageStore } from "./handshakeStore.js";

const table = new Map<string, { value: string; expires: number }>();
globalThis.fetch = async (_input, init) => {
  const parsed: unknown = JSON.parse(String(init?.body));
  const query = String(Reflect.get(Object(parsed), "query"));
  const rawParams: unknown = Reflect.get(Object(parsed), "params");
  const params = Array.isArray(rawParams) ? rawParams : [];
  const ok = (rows: unknown[][]) =>
    Response.json({
      rows,
      fields: [{ name: "value", dataTypeID: 25 }],
      command: "SELECT",
      rowCount: rows.length,
    });
  if (/from handshake_messages where key/.test(query)) {
    const row = table.get(String(params[0]));
    return row && row.expires > Number(params[1]) ? ok([[row.value]]) : ok([]);
  }
  if (/insert into handshake_messages/.test(query)) {
    table.set(String(params[0]), {
      value: String(params[1]),
      expires: Number(params[2]),
    });
    return ok([]);
  }
  if (/delete from handshake_messages where expires_at/.test(query)) {
    for (const [k, r] of table)
      if (r.expires <= Number(params[0])) table.delete(k);
    return ok([]);
  }
  return ok([]);
};

test("1292-S4 putting a message clears expired rows and keeps live ones", async () => {
  table.set("A", { value: "a", expires: 500 });
  table.set("C", { value: "c", expires: 5_000_000 });
  const store = neonMessageStore("postgres://x@localhost:1/db", () => 1_000);
  await store.put("B", "b", 60);
  assert.ok(!table.has("A"));
  assert.equal(await store.get("B"), "b");
  assert.ok(table.has("C"));
});
