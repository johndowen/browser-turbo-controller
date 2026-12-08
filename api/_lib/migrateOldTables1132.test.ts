import assert from "node:assert/strict";
import { test } from "node:test";
import { formatReport, migrateOldTables } from "./migrateOldTables.js";
import type { Sql } from "./neonRideFiles.js";

type Row = Record<string, unknown>;

const fakeDb = (seed: Record<string, Row[]>) => {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(seed))
    tables[k] = v.map((r) => ({ ...r }));
  const pk: Record<string, string[]> = {
    rider_ride_records: ["user_id", "id"],
    rider_workout_records: ["user_id", "id"],
    rider_plan_records: ["user_id", "date"],
    rider_setting_records: ["user_id", "key"],
  };
  let writes = 0;
  const sql: Sql = async (strings, ...values) => {
    const text = strings.join("?");
    const ins = /insert into (\w+)\s*\(([^)]*)\)/.exec(text);
    if (ins) {
      writes += 1;
      const table = ins[1] as string;
      const cols = (ins[2] as string).split(",").map((c) => c.trim());
      const arrays = values as unknown[][];
      const n = arrays[0]?.length ?? 0;
      const out: Row[] = [];
      for (let i = 0; i < n; i++) {
        const row: Row = {};
        if (table === "rider_ride_records") {
          const names = [
            "user_id",
            "id",
            "started_at",
            "duration_seconds",
            "load",
            "source",
            "name",
            "pointer",
          ];
          names.forEach((c, j) => {
            row[c] = arrays[j]?.[i];
          });
          Object.assign(row, {
            version: 1,
            deleted: false,
            seq: 1,
            summary: null,
          });
        } else {
          cols.forEach((c, j) => {
            row[c] = arrays[j]?.[i];
          });
        }
        const keyCols = pk[table] as string[];
        tables[table] ??= [];
        const rows = tables[table] as Row[];
        if (rows.some((r) => keyCols.every((c) => r[c] === row[c]))) continue;
        rows.push(row);
        out.push(row);
      }
      return out;
    }
    const sel = /from (\w+)/.exec(text);
    return (tables[sel?.[1] ?? ""] ?? []).map((r) => ({ ...r }));
  };
  return { sql, tables, writes: () => writes };
};

const seed = (): Record<string, Row[]> => ({
  rider_rides: [
    {
      user_id: "r1",
      id: "a",
      started_at: 10,
      duration_seconds: 60,
      load: 5,
      source: "turbo",
      name: "Ride A",
      pointer: "p/a",
    },
  ],
  rider_workouts: [
    { user_id: "r1", id: "w1", deleted: false, name: "W", body: "b", at: 3 },
    { user_id: "r1", id: "w2", deleted: true, name: "X", body: "x", at: 4 },
  ],
  rider_plans: [
    {
      user_id: "r1",
      id: "2026-12-01",
      deleted: false,
      name: "P",
      body: "pb",
      load: 7,
      at: 5,
    },
    {
      user_id: "r1",
      id: "2026-12-02",
      deleted: true,
      name: "Q",
      body: "q",
      load: null,
      at: 6,
    },
  ],
  rider_settings: [{ user_id: "r1", key: "ftp", value: { a: 1 }, at: 8 }],
  rider_ride_records: [],
  rider_workout_records: [],
  rider_plan_records: [],
  rider_setting_records: [],
  ride_files: [],
});

test("1132-S1 old rows are copied into the records tables with the mapped columns", async () => {
  const db = fakeDb(seed());
  await migrateOldTables(db.sql, { apply: true });
  assert.deepEqual(db.tables.rider_ride_records, [
    {
      user_id: "r1",
      id: "a",
      started_at: 10,
      duration_seconds: 60,
      load: 5,
      source: "turbo",
      name: "Ride A",
      pointer: "p/a",
      version: 1,
      deleted: false,
      seq: 1,
      summary: null,
    },
  ]);
  assert.deepEqual(db.tables.rider_workout_records, [
    { user_id: "r1", id: "w1", name: "W", body: "b", at: 3 },
  ]);
  assert.deepEqual(db.tables.rider_plan_records, [
    {
      user_id: "r1",
      date: "2026-12-01",
      name: "P",
      body: "pb",
      load: 7,
      at: 5,
    },
  ]);
  assert.deepEqual(db.tables.rider_setting_records, [
    { user_id: "r1", key: "ftp", body: '{"a":1}', at: 8 },
  ]);
});

test("1132-S2 an existing record with the same key is left as it was", async () => {
  const s = seed();
  s.rider_ride_records = [
    {
      user_id: "r1",
      id: "a",
      started_at: 1,
      duration_seconds: 1,
      load: null,
      source: "x",
      name: "Kept",
      pointer: "p/k",
      version: 4,
      deleted: false,
      seq: 9,
      summary: null,
    },
  ];
  s.rider_workout_records = [
    { user_id: "r1", id: "w1", name: "Kept", body: "k", at: 99 },
  ];
  s.rider_plan_records = [
    {
      user_id: "r1",
      date: "2026-12-01",
      name: "Kept",
      body: "k",
      load: null,
      at: 99,
    },
  ];
  s.rider_setting_records = [{ user_id: "r1", key: "ftp", body: "1", at: 99 }];
  const db = fakeDb(s);
  await migrateOldTables(db.sql, { apply: true });
  assert.deepEqual(db.tables.rider_ride_records, s.rider_ride_records);
  assert.deepEqual(db.tables.rider_workout_records, s.rider_workout_records);
  assert.deepEqual(db.tables.rider_plan_records, s.rider_plan_records);
  assert.deepEqual(db.tables.rider_setting_records, s.rider_setting_records);
});

test("1132-S3 old rows marked deleted are not copied", async () => {
  const db = fakeDb(seed());
  await migrateOldTables(db.sql, { apply: true });
  assert.deepEqual(
    db.tables.rider_workout_records?.map((r) => r.id),
    ["w1"],
  );
  assert.deepEqual(
    db.tables.rider_plan_records?.map((r) => r.date),
    ["2026-12-01"],
  );
});

test("1132-S4 a second apply inserts and changes nothing", async () => {
  const db = fakeDb(seed());
  await migrateOldTables(db.sql, { apply: true });
  const before = JSON.stringify(db.tables);
  const report = await migrateOldTables(db.sql, { apply: true });
  assert.equal(JSON.stringify(db.tables), before);
  assert.ok(report.tables.length > 0);
  assert.ok(report.tables.every((t) => t.insert === 0));
});

test("1132-S5 without apply nothing is written and the report matches and holds no names", async () => {
  const db = fakeDb(seed());
  const dry = await migrateOldTables(db.sql, { apply: false });
  assert.equal(db.writes(), 0);
  const applied = await migrateOldTables(fakeDb(seed()).sql, { apply: true });
  assert.deepEqual(dry, applied);
  assert.deepEqual(dry.missingFiles, [{ riderId: "r1", id: "a" }]);
  assert.deepEqual(
    dry.tables.find((t) => t.table === "rider_workout_records"),
    {
      riderId: "r1",
      table: "rider_workout_records",
      old: 2,
      existing: 0,
      insert: 1,
    },
  );
  const text = formatReport(dry, false);
  assert.ok(text.includes("r1") && !/Ride A|"a":1|pb/.test(text));
});
