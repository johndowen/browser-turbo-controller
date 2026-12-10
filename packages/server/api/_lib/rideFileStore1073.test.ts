import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";

const files = await import("./neonRideFiles.js").catch(() => undefined);
const chooser = await import("./rideFileStore.js").catch(() => undefined);
const checks = await import("./rideFileStoreChecks.js").catch(() => undefined);
const records = await import("./rideRecords.js").catch(() => undefined);

const fakeSql = () => {
  const table = new Map<string, { data: string; at: number }>();
  const statements: string[] = [];
  const sql = async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const text = strings.join("?").replace(/\s+/g, " ").trim();
    if (text.startsWith("create table")) return [];
    statements.push(text);
    if (text.startsWith("insert into ride_files")) {
      table.set(String(v[0]), { data: String(v[1]), at: Number(v[2]) });
      return [];
    }
    if (text.startsWith("select data"))
      return table.has(String(v[0]))
        ? [{ data: table.get(String(v[0]))?.data }]
        : [];
    if (text.startsWith("select pathname"))
      return [...table].map(([pathname, r]) => ({
        pathname,
        uploaded_at: String(r.at),
      }));
    if (text.includes("any(")) {
      for (const p of v[0] as string[]) table.delete(p);
      return [];
    }
    if (text.includes("like")) {
      const prefix = String(v[0]).slice(0, -1).replace(/\\(.)/g, "$1");
      for (const k of [...table.keys()])
        if (k.startsWith(prefix)) table.delete(k);
      return [];
    }
    throw new Error(`unexpected statement: ${text}`);
  };
  return { sql, table, statements };
};

const env = (setting?: string) => ({
  RIDE_FILE_STORE: setting,
  DATABASE_URL: ["postgres:", "", "u" + ":" + "p@localhost/db"].join("/"),
  BLOB_READ_WRITE_TOKEN: "t",
});

test("1073-S1 the setting picks neon when unset or neon, vercel-blob when set so, and 500 otherwise", () => {
  assert.ok(chooser, "the chooser module exists");
  const kind = (s?: string) => {
    const r = chooser.chooseRideFileStore(env(s));
    return r.ok ? r.kind : r;
  };
  assert.equal(kind(undefined), "neon");
  assert.equal(kind("neon"), "neon");
  assert.equal(kind("vercel-blob"), "vercel-blob");
  assert.deepEqual(kind("r2"), {
    ok: false,
    status: 500,
    body: { error: "unknown-ride-file-store" },
  });
});

test("1073-S2 the shared store checks all pass against the Neon store", async () => {
  assert.ok(files && checks, "the Neon store and the shared checks exist");
  const f = fakeSql();
  await checks.rideFileStoreChecks(() => files.neonRideFiles(f.sql, () => 5));
});

test("1073-S3 a Ride push with a file is one database write", async () => {
  assert.ok(files && records, "the Neon store and ride records exist");
  const f = fakeSql();
  const store = files.neonRideFiles(f.sql, () => 5);
  const auth: Auth = { verify: async () => ({ userId: "u1" }) };
  const rows = new Map<string, import("./rideRecords.js").RideRecord>();
  const reply = await records.handleRideRecords(
    {
      method: "PUT",
      authorization: "Bearer a",
      query: { id: undefined },
      body: {
        id: "r1",
        startedAt: 1,
        durationSeconds: 600,
        load: 42,
        source: "power",
        name: "Sweet",
        lines: ['{"ts":1}'],
      },
      now: 1_000_000,
    },
    {
      auth,
      db: {
        listRecords: async () => [...rows.values()],
        getRecord: async (_u, id) => rows.get(id) ?? null,
        putRecord: async (_u, row) => {
          rows.set(row.id, row);
        },
      },
      blobs: store.rideBlobs,
    },
  );
  assert.equal(reply.status, 200);
  assert.equal(f.statements.length, 1);
  assert.match(f.statements[0] ?? "", /^insert into ride_files/);
  assert.equal(f.table.size, 1);
});
