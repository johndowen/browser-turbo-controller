import type { Sql } from "./neonRideFiles.js";

type Row = Record<string, unknown>;

export type TableReport = {
  readonly riderId: string;
  readonly table: string;
  readonly old: number;
  readonly existing: number;
  readonly insert: number;
};

export type MigrationReport = {
  readonly tables: readonly TableReport[];
  readonly missingFiles: readonly { riderId: string; id: string }[];
};

type Plan = {
  readonly table: string;
  readonly oldRows: Row[];
  readonly existingKeys: Set<string>;
  readonly keyOf: (row: Row) => string;
  readonly copy: (rows: Row[]) => Promise<Row[]>;
  readonly skip: (row: Row) => boolean;
};

const key = (userId: unknown, k: unknown) =>
  `${String(userId)}\u0000${String(k)}`;

export const migrateOldTables = async (
  sql: Sql,
  options: { apply: boolean },
): Promise<MigrationReport> => {
  const col = (rows: Row[], name: string) => rows.map((r) => r[name]);
  const keys = (rows: Row[], name: string) =>
    new Set(rows.map((r) => key(r.user_id, r[name])));

  const oldRides = await sql`select * from rider_rides`;
  const oldWorkouts = await sql`select * from rider_workouts`;
  const oldPlans = await sql`select * from rider_plans`;
  const oldSettings = await sql`select * from rider_settings`;
  const rideRecords =
    await sql`select user_id, id, pointer from rider_ride_records`;
  const workoutRecords =
    await sql`select user_id, id from rider_workout_records`;
  const planRecords = await sql`select user_id, date from rider_plan_records`;
  const settingRecords =
    await sql`select user_id, key from rider_setting_records`;
  const files = await sql`select pathname from ride_files`;

  const plans: Plan[] = [
    {
      table: "rider_ride_records",
      oldRows: oldRides,
      existingKeys: keys(rideRecords, "id"),
      keyOf: (r) => key(r.user_id, r.id),
      skip: () => false,
      copy: (rows) => sql`
        insert into rider_ride_records
          (user_id, id, started_at, duration_seconds, load, source, name,
           pointer, version, deleted, seq, summary)
        select u, i, s, d, l, so, n, p, 1, false, 1, null
        from unnest(${col(rows, "user_id")}::text[], ${col(rows, "id")}::text[],
          ${col(rows, "started_at")}::double precision[],
          ${col(rows, "duration_seconds")}::double precision[],
          ${col(rows, "load")}::double precision[], ${col(rows, "source")}::text[],
          ${col(rows, "name")}::text[], ${col(rows, "pointer")}::text[])
          as t(u, i, s, d, l, so, n, p)
        on conflict (user_id, id) do nothing
        returning user_id, id`,
    },
    {
      table: "rider_workout_records",
      oldRows: oldWorkouts,
      existingKeys: keys(workoutRecords, "id"),
      keyOf: (r) => key(r.user_id, r.id),
      skip: (r) => r.deleted === true,
      copy: (rows) => sql`
        insert into rider_workout_records (user_id, id, name, body, at)
        select * from unnest(${col(rows, "user_id")}::text[], ${col(rows, "id")}::text[],
          ${col(rows, "name")}::text[], ${col(rows, "body")}::text[],
          ${col(rows, "at")}::double precision[])
        on conflict (user_id, id) do nothing
        returning user_id, id`,
    },
    {
      table: "rider_plan_records",
      oldRows: oldPlans,
      existingKeys: keys(planRecords, "date"),
      keyOf: (r) => key(r.user_id, r.id),
      skip: (r) => r.deleted === true,
      copy: (rows) => sql`
        insert into rider_plan_records (user_id, date, name, body, load, at)
        select * from unnest(${col(rows, "user_id")}::text[], ${col(rows, "id")}::text[],
          ${col(rows, "name")}::text[], ${col(rows, "body")}::text[],
          ${col(rows, "load")}::double precision[], ${col(rows, "at")}::double precision[])
        on conflict (user_id, date) do nothing
        returning user_id, date`,
    },
    {
      table: "rider_setting_records",
      oldRows: oldSettings,
      existingKeys: keys(settingRecords, "key"),
      keyOf: (r) => key(r.user_id, r.key),
      skip: () => false,
      copy: (rows) => sql`
        insert into rider_setting_records (user_id, key, body, at)
        select * from unnest(${col(rows, "user_id")}::text[], ${col(rows, "key")}::text[],
          ${rows.map((r) => JSON.stringify(r.value))}::text[],
          ${col(rows, "at")}::double precision[])
        on conflict (user_id, key) do nothing
        returning user_id, key`,
    },
  ];

  const tables: TableReport[] = [];
  const riderIds = (p: Plan, existing: Row[]) =>
    [
      ...new Set([...p.oldRows, ...existing].map((r) => String(r.user_id))),
    ].sort();
  const existingByTable: Record<string, Row[]> = {
    rider_ride_records: rideRecords,
    rider_workout_records: workoutRecords,
    rider_plan_records: planRecords,
    rider_setting_records: settingRecords,
  };

  for (const p of plans) {
    const existing = existingByTable[p.table] ?? [];
    const toInsert = p.oldRows.filter(
      (r) => !p.skip(r) && !p.existingKeys.has(p.keyOf(r)),
    );
    if (options.apply && toInsert.length > 0) await p.copy(toInsert);
    for (const riderId of riderIds(p, existing)) {
      tables.push({
        riderId,
        table: p.table,
        old: p.oldRows.filter((r) => r.user_id === riderId).length,
        existing: existing.filter((r) => r.user_id === riderId).length,
        insert: toInsert.filter((r) => r.user_id === riderId).length,
      });
    }
  }

  const have = new Set(files.map((f) => String(f.pathname)));
  const missingFiles = [
    ...rideRecords,
    ...oldRides.filter(
      (r) => !keys(rideRecords, "id").has(key(r.user_id, r.id)),
    ),
  ]
    .filter((r) => !have.has(String(r.pointer)))
    .map((r) => ({ riderId: String(r.user_id), id: String(r.id) }));

  return { tables, missingFiles };
};

export const formatReport = (report: MigrationReport, apply: boolean): string =>
  [
    apply ? "migrate-old-tables --apply" : "migrate-old-tables (dry run)",
    ...report.tables.map(
      (t) =>
        `rider ${t.riderId} ${t.table}: old ${t.old}, existing ${t.existing}, insert ${t.insert}`,
    ),
    ...report.missingFiles.map(
      (m) => `ride record without file: rider ${m.riderId} ride ${m.id}`,
    ),
  ].join("\n");
