import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./neonRideFiles.js";

const db = await import("./db.js").catch(() => undefined);

const recording = (
  pg: PGlite,
  seen: string[] = [],
): { seen: string[]; sql: Sql } => ({
  seen,
  sql: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    seen.push(text);
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  },
});
const U = "postgres://none";
type AnySql = Sql;
const stores = (sql: AnySql) => ({
  rec: db?.neonRideRecordsDb(U, sql),
  res: db?.neonRideResultsDb(U, sql),
  wo: db?.neonWorkoutRecordsDb(U, sql),
  aiw: db?.neonAiWorkoutsDb(U, sql),
  aip: db?.neonAiPlansDb(U, sql),
  aid: db?.neonAiDailyDb(U, sql),
});
const starts = (s: string, p: string) =>
  s.trimStart().toLowerCase().startsWith(p);
const colsOf = async (pg: PGlite, t: string) =>
  (
    await pg.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = '${t}'`,
    )
  ).rows.map((r) => r.column_name);

test("2387-S1 tables that are already up to date get no create or alter", async () => {
  const pg = new PGlite();
  const first = stores(recording(pg).sql);
  await first.rec?.listRecords("u1");
  await first.res?.listResults("u1");
  await first.wo?.list("u1");
  await first.aiw?.countMade("u1");
  await first.aip?.takeChanges("u1", "2027-01-06", 1, 100);
  await first.aid?.takeReads("u1", "2027-01-06", 1, 100);
  const { seen, sql } = recording(pg);
  const s = stores(sql);
  const marks: number[] = [];
  const calls = [
    () => s.rec?.listRecords("u1"),
    () => s.res?.listResults("u1"),
    () => s.wo?.list("u1"),
    () => s.aiw?.countMade("u1"),
    () => s.aip?.takeChanges("u1", "2027-01-06", 1, 100),
    () => s.aid?.takeReads("u1", "2027-01-06", 1, 100),
  ];
  for (const c of calls) {
    marks.push(seen.length);
    await c();
  }
  assert.ok(seen.length >= 6);
  assert.equal(
    seen.filter((t) => starts(t, "create") || starts(t, "alter")).length,
    0,
  );
  for (const m of marks)
    assert.ok(seen[m]?.includes("information_schema.columns"), `call at ${m}`);
});

test("2387-S2 a new empty database gets one alter for each of the two tables", async () => {
  const pg = new PGlite();
  const { seen, sql } = recording(pg);
  const a = await db?.neonRideRecordsDb(U, sql).listRecords("u1");
  const b = await db?.neonRideResultsDb(U, sql).listResults("u1");
  assert.deepEqual(a, []);
  assert.deepEqual(b, []);
  const rec = await colsOf(pg, "rider_ride_records");
  const res = await colsOf(pg, "rider_ride_results");
  for (const c of ["seq", "summary"]) assert.ok(rec.includes(c));
  for (const c of ["drift", "lines", "analysis"]) assert.ok(res.includes(c));
  assert.equal(
    seen.filter((t) => starts(t, "alter table rider_ride_records")).length,
    1,
  );
  assert.equal(
    seen.filter((t) => starts(t, "alter table rider_ride_results")).length,
    1,
  );
});

test("2387-S3 an older records table gets one alter that adds its two columns", async () => {
  const pg = new PGlite();
  await pg.exec(`create table rider_ride_records (
    user_id text not null, id text not null, started_at double precision not null,
    duration_seconds double precision not null, load double precision,
    source text not null, name text not null, version integer not null,
    deleted boolean not null default false, pointer text not null,
    primary key (user_id, id));
    insert into rider_ride_records values ('u1','r1',1,60,null,'s','n',1,false,'p')`);
  const { seen, sql } = recording(pg);
  const rows = await db?.neonRideRecordsDb(U, sql).listRecords("u1");
  assert.equal(rows?.length, 1);
  assert.equal(rows?.[0]?.id, "r1");
  assert.equal(seen.filter((t) => starts(t, "create")).length, 0);
  const alters = seen.filter((t) =>
    starts(t, "alter table rider_ride_records"),
  );
  assert.equal(alters.length, 1);
  assert.equal(alters[0]?.split("add column if not exists").length, 3);
});

test("2387-S4 db.ts holds four alters, twelve added columns and five look-ups", () => {
  const src = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  const n = (t: string) => src.split(t).length - 1;
  assert.equal(n("alter table"), 4);
  assert.equal(n("add column if not exists"), 12);
  assert.equal(n("information_schema.columns"), 5);
});
