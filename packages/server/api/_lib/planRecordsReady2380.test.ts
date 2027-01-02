import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const dbMod = await import("./db.js").catch(() => undefined);

const recorded = (pg: PGlite) => {
  const seen: string[] = [];
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    seen.push(text);
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  return { seen, sql };
};
const norm = (t: string) => t.trimStart().toLowerCase();
const noSent =
  "create table rider_plan_records (user_id text not null, date text not null, name text not null, body text not null, load double precision, at double precision not null, plan_name text, made_by text, made_by_name text, rider_changed boolean not null default false, primary key (user_id, date))";
const full =
  "create table rider_plan_records (user_id text not null, date text not null, name text not null, body text not null, load double precision, at double precision not null, plan_name text, made_by text, made_by_name text, rider_changed boolean not null default false, sent jsonb, primary key (user_id, date))";
const old =
  "create table rider_plan_records (user_id text not null, date text not null, name text not null, body text not null, load double precision, at double precision not null, primary key (user_id, date))";

test("2380-S1 a table with every column is only looked up and read", async () => {
  const pg = new PGlite();
  await pg.exec(full);
  const { seen, sql } = recorded(pg);
  const rows = await dbMod
    ?.neonPlanRecordsDb?.("postgres://none", sql)
    .list("u1");
  assert.deepEqual(rows, []);
  assert.equal(seen.length, 2);
  assert.ok(seen[0]?.includes("information_schema.columns"));
  assert.ok(seen[0]?.includes("rider_plan_records"));
  assert.ok(
    seen.every(
      (t) => !norm(t).startsWith("create") && !norm(t).startsWith("alter"),
    ),
  );
});

test("2380-S2 a missing table or column is added once", async () => {
  const fresh = recorded(new PGlite());
  const rows = await dbMod
    ?.neonPlanRecordsDb?.("postgres://none", fresh.sql)
    .list("u1");
  assert.deepEqual(rows, []);
  assert.equal(fresh.seen.length, 4);
  assert.ok(fresh.seen[0]?.includes("information_schema.columns"));
  assert.ok(
    norm(fresh.seen[1] ?? "").startsWith(
      "create table if not exists rider_plan_records",
    ),
  );
  const alter = fresh.seen[2] ?? "";
  assert.ok(norm(alter).startsWith("alter table rider_plan_records"));
  assert.equal(alter.split("add column if not exists").length - 1, 5);

  const pg = new PGlite();
  await pg.exec(old);
  await pg.exec(
    "insert into rider_plan_records values ('u1','2027-01-07','Mine','-1h 60%',null,1)",
  );
  const o = recorded(pg);
  const got = await dbMod
    ?.neonPlanRecordsDb?.("postgres://none", o.sql)
    .list("u1");
  assert.deepEqual(got, [
    {
      date: "2027-01-07",
      name: "Mine",
      text: "-1h 60%",
      load: null,
      at: 1,
      createdWith: null,
      planName: null,
      sent: null,
    },
  ]);
  assert.equal(o.seen.length, 3);
  assert.ok(norm(o.seen[1] ?? "").startsWith("alter table rider_plan_records"));
  assert.ok(o.seen.every((t) => !norm(t).startsWith("create")));
});

test("2476-S1 a table without sent gains it in place and remembers each send", async () => {
  const pg = new PGlite();
  await pg.exec(noSent);
  await pg.exec(
    "insert into rider_plan_records (user_id, date, name, body, load, at) values ('u1','2027-01-07','Mine','-1h 60%',null,1)",
  );
  const r = recorded(pg);
  const db = dbMod?.neonPlanRecordsDb?.("postgres://none", r.sql);
  const row = (sent: unknown) => ({
    date: "2027-01-07",
    name: "Mine",
    text: "-1h 60%",
    load: null,
    at: 1,
    createdWith: null,
    planName: null,
    sent,
  });
  assert.deepEqual(await db?.list("u1"), [row(null)]);
  const alters = r.seen.filter((t) =>
    norm(t).startsWith("alter table rider_plan_records"),
  );
  assert.equal(alters.length, 1);
  assert.ok(alters[0]?.includes("add column if not exists sent jsonb"));
  const first = r.seen.slice(0, r.seen.length);
  assert.ok(
    first.every(
      (t) => !norm(t).startsWith("create") && !norm(t).includes("drop"),
    ),
  );
  await db?.markSent?.("u1", ["2027-01-07", "2027-01-09"], {
    ok: false,
    at: 5,
  });
  assert.deepEqual(await db?.list("u1"), [row({ ok: false, at: 5 })]);
  const all = await pg.query("select sent from rider_plan_records");
  assert.deepEqual(all.rows, [{ sent: { ok: false, at: 5 } }]);
  await db?.markSent?.("u2", ["2027-01-07"], { ok: true, at: 6 });
  assert.deepEqual(await db?.list("u1"), [row({ ok: false, at: 5 })]);
  await db?.put("u1", {
    date: "2027-01-07",
    name: "Mine",
    text: "-1h 60%",
    load: null,
    at: 7,
  });
  const after = await pg.query("select sent from rider_plan_records");
  assert.deepEqual(after.rows, [{ sent: null }]);

  const ai = dbMod?.neonAiPlansDb?.("postgres://none", r.sql);
  await ai?.addMade("u1", [
    {
      date: "2027-01-08",
      name: "Easy",
      text: "-1h 60%",
      load: 40,
      at: 2,
      planName: "Block",
      madeBy: "c1",
      madeByName: "Claude",
    },
  ]);
  await ai?.markSent?.("u1", ["2027-01-08"], { ok: true, at: 8 });
  const made = (await db?.list("u1"))?.find((x) => x.date === "2027-01-08");
  assert.equal(made?.createdWith, "Claude");
  assert.equal(made?.planName, "Block");
  assert.deepEqual(made?.sent, { ok: true, at: 8 });
  await ai?.changeMade("u1", "c1", "2027-01-08", {
    date: "2027-01-08",
    name: "Easy",
    text: "-50m 62%",
    load: 40,
    at: 9,
  });
  const changed = (await db?.list("u1"))?.find((x) => x.date === "2027-01-08");
  assert.equal(changed?.sent, null);
  assert.equal(changed?.createdWith, "Claude");
});
