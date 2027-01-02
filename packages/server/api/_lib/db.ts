import { neon as rawNeon } from "@neondatabase/serverless";
import type { AccountDb } from "./account.js";
import type { AiToolsDb } from "./aiTools.js";
import type { DailyFitnessDb } from "./dailyFitness.js";
import { activeMeter, meteredQuery, meteredSql } from "./dbMeter.js";
import type { AiPlansDb } from "./mcpPlanAdd.js";
import type { McpDailyReads } from "./mcpStreams.js";
import type { AiWorkoutsDb } from "./mcpWorkoutAdd.js";
import type { Sql } from "./neonRideFiles.js";
import type { PlanRecordsDb, PlanRestDb } from "./planRecords.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type {
  RideDrift,
  RideResult,
  RideResultParts,
  RideResultsDb,
  RideSampleRow,
} from "./rideResults.js";
import type { SettingRecordsDb } from "./settingRecords.js";
import { settingRecordsStore } from "./settingRecordsStore.js";
import type { SettingsDb } from "./settings.js";
import type { WorkoutRecordsDb } from "./workoutRecords.js";

const neon = (url: string) => {
  const meter = activeMeter();
  const raw = rawNeon(url);
  return Object.assign(meteredSql(raw, meter), {
    query: meteredQuery(raw.query, meter),
  });
};

export interface Db {
  touchRider(userId: string): Promise<{ createdAt: string }>;
}

export const neonDb = (url: string): Db => {
  const sql = neon(url);
  return {
    async touchRider(userId) {
      await sql`create table if not exists riders (
        user_id text primary key,
        created_at timestamptz not null default now()
      )`;
      const rows = await sql`
        insert into riders (user_id) values (${userId})
        on conflict (user_id) do update set user_id = excluded.user_id
        returning created_at`;
      const first = rows[0];
      return { createdAt: new Date(first?.created_at).toISOString() };
    },
  };
};

export const neonSettingsDb = (url: string): SettingsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_settings (
    user_id text not null,
    key text not null,
    value jsonb,
    at double precision not null,
    primary key (user_id, key)
  )`;
  return {
    async allSettings(userId) {
      await ready;
      const rows = await sql`
        select key, value, at from rider_settings where user_id = ${userId}`;
      return Object.fromEntries(
        rows.map((r) => [r.key, { value: r.value, at: Number(r.at) }]),
      );
    },
    async putSetting(userId, key, setting) {
      await ready;
      await sql`
        insert into rider_settings (user_id, key, value, at)
        values (${userId}, ${key}, ${JSON.stringify(setting.value)}::jsonb, ${setting.at})
        on conflict (user_id, key) do update
          set value = excluded.value, at = excluded.at
          where rider_settings.at <= excluded.at`;
    },
  };
};

export const RIDER_TABLES = [
  "rider_settings",
  "rider_setting_records",
  "rider_ride_records",
  "rider_workout_records",
  "rider_plan_records",
  "rider_daily_fitness",
  "rider_daily_fitness_mark",
  "rider_ride_results",
  "rider_ai_tools",
  "rider_ai_daily",
  "rider_workouts",
  "rider_plans",
  "rider_rides",
  "rider_deleted_rides",
  "rider_ride_debriefs",
  "riders",
] as const;

export interface AccountSql {
  query(text: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  transaction(
    statements: { text: string; params: unknown[] }[],
  ): Promise<unknown>;
}

export const accountDbWith = (sql: AccountSql): AccountDb => ({
  async deleteRider(userId) {
    const found = await sql.query(
      "select name from unnest($1::text[]) as name where to_regclass(name) is not null",
      [RIDER_TABLES],
    );
    const present = new Set(found.map((r) => r.name));
    await sql.transaction(
      RIDER_TABLES.filter((t) => present.has(t)).map((t) => ({
        text: `delete from ${t} where user_id = $1`,
        params: [userId],
      })),
    );
  },
});

export const neonAccountDb = (url: string): AccountDb => {
  const raw = rawNeon(url);
  return accountDbWith({
    query: (text, params) => raw.query(text, params),
    transaction: (statements) =>
      raw.transaction(statements.map((s) => raw.query(s.text, s.params))),
  });
};

const once = (run: () => PromiseLike<unknown>) => {
  let started: Promise<unknown> | undefined;
  return () => {
    started ??= Promise.resolve(run());
    return started;
  };
};

const ensureColumns = async (
  have: readonly Record<string, unknown>[],
  needed: readonly string[],
  create: () => PromiseLike<unknown>,
  upgrade: () => PromiseLike<unknown>,
) => {
  const names = new Set(have.map((r) => String(r.column_name)));
  if (names.size === 0) await create();
  if (needed.some((c) => !names.has(c))) await upgrade();
};

const ensureWorkoutTable = async (sql: Sql) =>
  ensureColumns(
    await sql`select column_name from information_schema.columns
      where table_name = 'rider_workout_records'`,
    ["made_by", "made_by_name", "rider_changed"],
    () => sql`create table if not exists rider_workout_records (
    user_id text not null,
    id text not null,
    name text not null,
    body text not null,
    at double precision not null,
    primary key (user_id, id)
  )`,
    () => sql`alter table rider_workout_records
      add column if not exists made_by text,
      add column if not exists made_by_name text,
      add column if not exists rider_changed boolean not null default false`,
  );

const ensurePlanTable = async (sql: Sql) =>
  ensureColumns(
    await sql`select column_name from information_schema.columns
      where table_name = 'rider_plan_records'`,
    ["plan_name", "made_by", "made_by_name", "rider_changed", "sent"],
    () => sql`create table if not exists rider_plan_records (
    user_id text not null,
    date text not null,
    name text not null,
    body text not null,
    load double precision,
    at double precision not null,
    sent jsonb,
    primary key (user_id, date)
  )`,
    () => sql`alter table rider_plan_records
      add column if not exists plan_name text,
      add column if not exists made_by text,
      add column if not exists made_by_name text,
      add column if not exists rider_changed boolean not null default false,
      add column if not exists sent jsonb`,
  );

const ensureDailyTable = async (sql: Sql) =>
  ensureColumns(
    await sql`select column_name from information_schema.columns
      where table_name = 'rider_ai_daily'`,
    ["count"],
    () => sql`create table if not exists rider_ai_daily (
      user_id text not null,
      day text not null,
      kind text not null,
      count integer not null,
      primary key (user_id, day, kind)
    )`,
    async () => undefined,
  );

export const neonRideRecordsDb = (
  url: string,
  sql: Sql = neon(url),
): RideRecordsDb & Required<Pick<RideRecordsDb, "listRange">> => {
  const upgradedSummary = once(async () =>
    ensureColumns(
      await sql`select column_name from information_schema.columns
        where table_name = 'rider_ride_records'`,
      ["seq", "summary"],
      () => sql`create table if not exists rider_ride_records (
    user_id text not null,
    id text not null,
    started_at double precision not null,
    duration_seconds double precision not null,
    load double precision,
    source text not null,
    name text not null,
    version integer not null,
    deleted boolean not null default false,
    pointer text not null,
    primary key (user_id, id)
  )`,
      () => sql`alter table rider_ride_records
        add column if not exists seq integer not null default 0,
        add column if not exists summary jsonb`,
    ),
  );
  const toRow = (r: Record<string, unknown>) => ({
    id: String(r.id),
    summary: r.summary ?? null,
    startedAt: Number(r.started_at),
    durationSeconds: Number(r.duration_seconds),
    load: r.load === null ? null : Number(r.load),
    source: String(r.source),
    name: String(r.name),
    version: Number(r.version),
    deleted: Boolean(r.deleted),
    pointer: String(r.pointer),
    seq: Number(r.seq ?? 0),
  });
  return {
    async listRecords(userId) {
      await upgradedSummary();
      const rows = await sql`
        select * from rider_ride_records where user_id = ${userId}`;
      return rows.map(toRow);
    },
    async listRange(userId, from, to) {
      await upgradedSummary();
      const rows = await sql`
        select * from rider_ride_records where user_id = ${userId} and started_at >= ${from} and started_at < ${to} order by started_at`;
      return rows.map(toRow);
    },
    async lastSeq(userId) {
      await upgradedSummary();
      const rows = await sql`
        select coalesce(max(seq), 0) as seq from rider_ride_records
        where user_id = ${userId}`;
      return Number(rows[0]?.seq ?? 0);
    },
    async listSyncKeys(userId) {
      await upgradedSummary();
      const rows = await sql`
        select id, pointer, deleted, seq from rider_ride_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        id: String(r.id),
        pointer: String(r.pointer),
        deleted: Boolean(r.deleted),
        seq: Number(r.seq),
      }));
    },
    async listChanged(userId, since, alsoIds) {
      await upgradedSummary();
      const rows = await sql`
        select * from rider_ride_records
        where user_id = ${userId}
        and (seq > ${since} or id = any(${alsoIds}))`;
      return rows.map(toRow);
    },
    async getRecord(userId, id) {
      await upgradedSummary();
      const rows = await sql`
        select * from rider_ride_records
        where user_id = ${userId} and id = ${id}`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    async listLackingBlocks(userId, limit) {
      await upgradedSummary();
      const rows = await sql`
        select id, version from rider_ride_records
        where user_id = ${userId} and not deleted
        and jsonb_typeof(summary) = 'object' and summary -> 'blocks' is null
        order by started_at desc limit ${limit}`;
      return rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
      }));
    },
    async addBlocks(userId, id, version, blocks) {
      await upgradedSummary();
      const rows = await sql`
        update rider_ride_records
        set summary = summary || jsonb_build_object('blocks', ${JSON.stringify(blocks)}::jsonb),
          version = version + 1,
          seq = (select coalesce(max(seq), 0) + 1 from rider_ride_records where user_id = ${userId})
        where user_id = ${userId} and id = ${id} and version = ${version}
        and not deleted and jsonb_typeof(summary) = 'object'
        and summary -> 'blocks' is null
        returning id`;
      return rows.length === 1;
    },
    async putRecord(userId, row) {
      await upgradedSummary();
      await sql`
        insert into rider_ride_records
          (user_id, id, started_at, duration_seconds, load, source, name,
           version, deleted, pointer, seq, summary)
        values (${userId}, ${row.id}, ${row.startedAt}, ${row.durationSeconds},
          ${row.load}, ${row.source}, ${row.name}, ${row.version},
          ${row.deleted}, ${row.pointer}, ${row.seq ?? 0},
          ${row.summary == null ? null : JSON.stringify(row.summary)}::jsonb)
        on conflict (user_id, id) do update set
          started_at = excluded.started_at,
          duration_seconds = excluded.duration_seconds,
          load = excluded.load, source = excluded.source,
          name = excluded.name, version = excluded.version,
          deleted = excluded.deleted, pointer = excluded.pointer,
          seq = excluded.seq, summary = excluded.summary
        where not rider_ride_records.deleted`;
    },
  };
};

export const neonWorkoutRecordsDb = (
  url: string,
  sql: Sql = neon(url),
): WorkoutRecordsDb => {
  const ready = once(() => ensureWorkoutTable(sql));
  return {
    async list(userId) {
      await ready();
      const rows = await sql`
        select id, name, body, at,
          case when made_by is not null and not rider_changed
            then coalesce(made_by_name, '') end as created_with
        from rider_workout_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        text: String(r.body),
        at: Number(r.at),
        createdWith: r.created_with == null ? null : String(r.created_with),
      }));
    },
    async put(userId, row) {
      await ready();
      await sql`
        insert into rider_workout_records (user_id, id, name, body, at)
        values (${userId}, ${row.id}, ${row.name}, ${row.text}, ${row.at})
        on conflict (user_id, id) do update set
          name = excluded.name, body = excluded.body, at = excluded.at,
          rider_changed = true`;
    },
    async remove(userId, id) {
      await ready();
      await sql`
        delete from rider_workout_records
        where user_id = ${userId} and id = ${id}`;
    },
  };
};

export const neonAiWorkoutsDb = (
  url: string,
  sql: Sql = neon(url),
): AiWorkoutsDb => {
  const ready = once(() => ensureWorkoutTable(sql));
  return {
    async add(userId, row) {
      await ready();
      await sql`
        insert into rider_workout_records (user_id, id, name, body, at, made_by, made_by_name)
        values (${userId}, ${row.id}, ${row.name}, ${row.text}, ${row.at}, ${row.madeBy}, ${row.madeByName})`;
    },
    async countMade(userId) {
      await ready();
      const rows = await sql`
        select count(*)::int as n from rider_workout_records
        where user_id = ${userId} and made_by is not null`;
      return Number(rows[0]?.n ?? 0);
    },
    async updateMade(userId, clientId, row) {
      await ready();
      const rows = await sql`
        update rider_workout_records
        set name = ${row.name}, body = ${row.text}, at = ${row.at}
        where user_id = ${userId} and id = ${row.id}
          and made_by = ${clientId} and rider_changed = false
        returning id`;
      return rows.length > 0;
    },
    async removeMade(userId, clientId, id) {
      await ready();
      const rows = await sql`
        delete from rider_workout_records
        where user_id = ${userId} and id = ${id}
          and made_by = ${clientId} and rider_changed = false
        returning id`;
      return rows.length > 0;
    },
  };
};

const readSent = (v: unknown): { ok: boolean; at: number } | null => {
  const o: unknown = typeof v === "string" ? JSON.parse(v) : v;
  if (typeof o !== "object" || o === null) return null;
  const ok: unknown = Reflect.get(o, "ok");
  const at: unknown = Reflect.get(o, "at");
  return typeof ok === "boolean" && typeof at === "number" ? { ok, at } : null;
};

const writeSent = async (
  sql: Sql,
  userId: string,
  dates: readonly string[],
  sent: { readonly ok: boolean; readonly at: number },
) => {
  await sql`
    update rider_plan_records
    set sent = ${JSON.stringify({ ok: sent.ok, at: sent.at })}::jsonb
    where user_id = ${userId} and date = any(${dates}::text[])`;
};

export const neonPlanRecordsDb = (
  url: string,
  sql: Sql = neon(url),
): PlanRecordsDb & PlanRestDb => {
  const ready = once(() => ensurePlanTable(sql));
  return {
    async list(userId) {
      await ready();
      const rows = await sql`
        select date, name, body, load, at,
          case when made_by is not null and not rider_changed
            then coalesce(made_by_name, '') end as created_with,
          case when made_by is not null and not rider_changed
            then plan_name end as plan_name,
          sent
        from rider_plan_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        date: String(r.date),
        name: String(r.name),
        text: String(r.body),
        load: r.load === null ? null : Number(r.load),
        at: Number(r.at),
        createdWith: r.created_with == null ? null : String(r.created_with),
        planName: r.plan_name == null ? null : String(r.plan_name),
        sent: readSent(r.sent),
      }));
    },
    async markSent(userId, dates, sent) {
      if (dates.length === 0) return;
      await ready();
      await writeSent(sql, userId, dates, sent);
    },
    async put(userId, row) {
      await ready();
      await sql`
        insert into rider_plan_records (user_id, date, name, body, load, at)
        values (${userId}, ${row.date}, ${row.name}, ${row.text}, ${row.load}, ${row.at})
        on conflict (user_id, date) do update set
          name = excluded.name, body = excluded.body,
          load = excluded.load, at = excluded.at,
          rider_changed = true, sent = null`;
    },
    async remove(userId, date) {
      await ready();
      await sql`
        delete from rider_plan_records
        where user_id = ${userId} and date = ${date}`;
    },
    async planRest(userId, date, from, skip) {
      await ready();
      const rows = await sql`
        select o.plan_name as name, count(*)::int as days
        from rider_plan_records o
        join rider_plan_records t
          on t.user_id = o.user_id and t.plan_name = o.plan_name
          and t.made_by = o.made_by
        where t.user_id = ${userId} and t.date = ${date}
          and t.made_by is not null and not t.rider_changed
          and t.plan_name is not null
          and o.made_by is not null and not o.rider_changed
          and o.date >= ${from}
          and not (o.date = any(${skip}::text[]))
        group by o.plan_name`;
      const r = rows[0];
      return r ? { name: String(r.name), days: Number(r.days) } : null;
    },
    async removePlanRest(userId, date, from, skip) {
      await ready();
      const rows = await sql`
        delete from rider_plan_records o
        using rider_plan_records t
        where t.user_id = ${userId} and t.date = ${date}
          and t.made_by is not null and not t.rider_changed
          and t.plan_name is not null
          and o.user_id = t.user_id and o.plan_name = t.plan_name
          and o.made_by = t.made_by
          and not o.rider_changed and o.date >= ${from}
          and not (o.date = any(${skip}::text[]))
        returning o.date`;
      return rows.map((r) => String(r.date));
    },
  };
};

export const neonAiDailyDb = (
  url: string,
  sql: Sql = neon(url),
): McpDailyReads => {
  const ready = once(() => ensureDailyTable(sql));
  return {
    async takeReads(userId, day, count, limit) {
      await ready();
      const rows = await sql`
        insert into rider_ai_daily (user_id, day, kind, count)
        select ${userId}, ${day}, 'ride_detail', ${count}::int
        where ${count}::int <= ${limit}::int
        on conflict (user_id, day, kind) do update
          set count = rider_ai_daily.count + ${count}::int
          where rider_ai_daily.count + ${count}::int <= ${limit}::int
        returning count`;
      return rows.length > 0;
    },
  };
};

export const neonAiPlansDb = (url: string, sql: Sql = neon(url)): AiPlansDb => {
  const ready = once(async () => {
    await ensurePlanTable(sql);
    await ensureDailyTable(sql);
  });
  return {
    async takeChanges(userId, day, count, limit) {
      await ready();
      const rows = await sql`
        insert into rider_ai_daily (user_id, day, kind, count)
        select ${userId}, ${day}, 'calendar', ${count}::int
        where ${count}::int <= ${limit}::int
        on conflict (user_id, day, kind) do update
          set count = rider_ai_daily.count + ${count}::int
          where rider_ai_daily.count + ${count}::int <= ${limit}::int
        returning count`;
      return rows.length > 0;
    },
    async addMade(userId, rows) {
      if (rows.length === 0) return [];
      await ready();
      const saved = await sql`
        insert into rider_plan_records
          (user_id, date, name, body, load, at, plan_name, made_by, made_by_name)
        select ${userId}, * from unnest(
          ${rows.map((r) => r.date)}::text[],
          ${rows.map((r) => r.name)}::text[],
          ${rows.map((r) => r.text)}::text[],
          ${rows.map((r) => r.load)}::double precision[],
          ${rows.map((r) => r.at)}::double precision[],
          ${rows.map((r) => r.planName)}::text[],
          ${rows.map((r) => r.madeBy)}::text[],
          ${rows.map((r) => r.madeByName)}::text[])
        on conflict (user_id, date) do nothing
        returning date`;
      return saved.map((r) => String(r.date));
    },
    async markSent(userId, dates, sent) {
      if (dates.length === 0) return;
      await ready();
      await writeSent(sql, userId, dates, sent);
    },
    async changeMade(userId, clientId, date, row) {
      await ready();
      const rows = await sql`
        update rider_plan_records
        set date = ${row.date}, name = ${row.name}, body = ${row.text},
          load = ${row.load}, at = ${row.at}, sent = null
        where user_id = ${userId} and date = ${date}
          and made_by = ${clientId} and rider_changed = false
          and (${row.date} = ${date} or not exists (
            select 1 from rider_plan_records o
            where o.user_id = ${userId} and o.date = ${row.date}))
        returning date`;
      return rows.length > 0;
    },
    async removeMade(userId, clientId, date) {
      await ready();
      const rows = await sql`
        delete from rider_plan_records
        where user_id = ${userId} and date = ${date}
          and made_by = ${clientId} and rider_changed = false
        returning date`;
      return rows.length > 0;
    },
  };
};

export const neonSettingRecordsDb = (
  url: string,
  build: (url: string) => {
    query: (text: string, params?: unknown[]) => Promise<unknown>;
  } = neon,
): SettingRecordsDb => {
  const sql = build(url);
  return settingRecordsStore(
    async (text, params) =>
      (await sql.query(text, params)) as Record<string, unknown>[],
  );
};

export const neonDailyFitnessDb = (url: string): DailyFitnessDb => {
  const sql = neon(url);
  const ready = once(
    () => sql`create table if not exists rider_daily_fitness (
    user_id text not null,
    day text not null,
    load double precision not null,
    ride_count integer not null,
    duration_seconds double precision not null,
    distance_meters double precision not null,
    fitness double precision not null,
    fatigue double precision not null,
    form double precision not null,
    primary key (user_id, day)
  )`,
  );
  const markReady = once(
    () => sql`create table if not exists rider_daily_fitness_mark (
    user_id text primary key,
    through_seq bigint not null
  )`,
  );
  const toRow = (r: Record<string, unknown>) => ({
    day: String(r.day),
    load: Number(r.load),
    rideCount: Number(r.ride_count),
    durationSeconds: Number(r.duration_seconds),
    distanceMeters: Number(r.distance_meters),
    fitness: Number(r.fitness),
    fatigue: Number(r.fatigue),
    form: Number(r.form),
  });
  return {
    async range(userId, from, to) {
      await ready();
      const rows = await sql`
        select * from rider_daily_fitness
        where user_id = ${userId} and day >= ${from} and day <= ${to}
        order by day`;
      return rows.map(toRow);
    },
    async before(userId, day) {
      await ready();
      const rows = await sql`
        select * from rider_daily_fitness
        where user_id = ${userId} and day < ${day}
        order by day desc limit 1`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    async throughSeq(userId) {
      await markReady();
      const rows = await sql`
        select through_seq from rider_daily_fitness_mark
        where user_id = ${userId}`;
      return Number(rows[0]?.through_seq ?? 0);
    },
    async setThroughSeq(userId, seq) {
      await markReady();
      await sql`
        insert into rider_daily_fitness_mark (user_id, through_seq)
        values (${userId}, ${seq})
        on conflict (user_id) do update set through_seq = ${seq}`;
    },
    async count(userId) {
      await ready();
      const rows = await sql`
        select count(*)::int as n from rider_daily_fitness
        where user_id = ${userId}`;
      return Number(rows[0]?.n ?? 0);
    },
    async replaceFrom(userId, day, rows) {
      await ready();
      await sql`
        delete from rider_daily_fitness
        where user_id = ${userId} and day >= ${day}`;
      if (rows.length === 0) return;
      await sql`
        insert into rider_daily_fitness
          (user_id, day, load, ride_count, duration_seconds, distance_meters,
           fitness, fatigue, form)
        select ${userId}, * from unnest(
          ${rows.map((r) => r.day)}::text[],
          ${rows.map((r) => r.load)}::double precision[],
          ${rows.map((r) => r.rideCount)}::integer[],
          ${rows.map((r) => r.durationSeconds)}::double precision[],
          ${rows.map((r) => r.distanceMeters)}::double precision[],
          ${rows.map((r) => r.fitness)}::double precision[],
          ${rows.map((r) => r.fatigue)}::double precision[],
          ${rows.map((r) => r.form)}::double precision[])
        on conflict (user_id, day) do nothing`;
    },
  };
};

const isDrift = (v: unknown): v is RideDrift =>
  typeof v === "object" &&
  v !== null &&
  "samples" in v &&
  Array.isArray(v.samples);

const orNull = (v: unknown): number | null =>
  typeof v === "number" ? v : null;

const sampleRows = (v: unknown): RideSampleRow[] => {
  if (!Array.isArray(v)) return [];
  const out: RideSampleRow[] = [];
  for (const s of v) {
    if (typeof s !== "object" || s === null) continue;
    if (!("second" in s) || typeof s.second !== "number") continue;
    out.push({
      second: s.second,
      power: "power" in s ? orNull(s.power) : null,
      heartRate: "heartRate" in s ? orNull(s.heartRate) : null,
      cadence: "cadence" in s ? orNull(s.cadence) : null,
      speed: "speed" in s ? orNull(s.speed) : null,
      ...("distance" in s ? { distance: orNull(s.distance) } : {}),
    });
  }
  return out;
};

const numberRecord = (v: unknown): Record<string, number> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(
        Object.entries(v).filter(
          (e): e is [string, number] => typeof e[1] === "number",
        ),
      )
    : {};

export const neonRideResultsDb = (
  url: string,
  sql: Sql = neon(url),
): RideResultsDb & Required<Pick<RideResultsDb, "getResult">> => {
  const ready = once(async () =>
    ensureColumns(
      await sql`select column_name from information_schema.columns
        where table_name = 'rider_ride_results'`,
      ["drift", "lines", "analysis"],
      () => sql`create table if not exists rider_ride_results (
    user_id text not null,
    ride_id text not null,
    started_at double precision not null,
    outdoor boolean not null,
    has_power boolean not null,
    bests jsonb not null,
    samples jsonb not null,
    power_bands jsonb not null,
    heart_rate_bands jsonb not null,
    primary key (user_id, ride_id)
  )`,
      () => sql`alter table rider_ride_results
        add column if not exists drift jsonb,
        add column if not exists lines jsonb,
        add column if not exists analysis jsonb`,
    ),
  );
  const list = async (
    userId: string,
    parts?: RideResultParts,
    only?: string,
  ): Promise<RideResult[]> => {
    await ready();
    const samplesKey = "samples";
    const withEfforts = parts?.drift === "efforts";
    const withDrift = parts?.drift !== false && !withEfforts;
    const keepBests = parts?.only === undefined || parts.only === "bests";
    const keepPower = parts?.only === undefined || parts.only === "bands";
    const keepHeart = parts?.only === undefined;
    const rows = only
      ? await sql`
        select ride_id, started_at, outdoor, has_power, bests,
          case when ${withDrift} then drift end as drift,
          samples, power_bands, heart_rate_bands,
          lines is not null as complete,
          lines = '[]'::jsonb as no_recording
        from rider_ride_results
        where user_id = ${userId} and ride_id = ${only}`
      : parts?.samples !== false
        ? await sql`
        select ride_id, started_at, outdoor, has_power, bests,
          case when ${withDrift} then drift end as drift,
          samples, power_bands, heart_rate_bands,
          lines is not null as complete,
          lines = '[]'::jsonb as no_recording
        from rider_ride_results where user_id = ${userId}`
        : await sql`
        select ride_id, started_at, outdoor, has_power,
          case when ${keepBests} then bests end as bests,
          case when ${withEfforts} then jsonb_build_object(
            'ftp', drift->'ftp',
            'efforts', drift->'efforts',
            'effortsFtp', drift->'effortsFtp',
            'durability', drift->'durability',
            'durabilityRule', drift->'durabilityRule',
            ${samplesKey}::text, case
              when coalesce((drift->>'ftp')::double precision, 0) > 0
                or drift->'effortsFtp' is not null
                then '[]'::jsonb
              else coalesce(drift->${samplesKey}::text, '[]'::jsonb) end)
          end as drift,
          case when ${keepPower} then power_bands end as power_bands,
          case when ${keepHeart} then heart_rate_bands end as heart_rate_bands,
          lines is not null as complete,
          lines = '[]'::jsonb as no_recording
        from rider_ride_results where user_id = ${userId}`;
    return rows.map(
      (r): RideResult => ({
        id: String(r.ride_id),
        startedAt: Number(r.started_at),
        outdoor: Boolean(r.outdoor),
        hasPower: Boolean(r.has_power),
        bests: Array.isArray(r.bests)
          ? r.bests.map((v) => (typeof v === "number" ? v : null))
          : [],
        samples: sampleRows(r.samples),
        powerBands: numberRecord(r.power_bands),
        heartRateBands: numberRecord(r.heart_rate_bands),
        complete: Boolean(r.complete),
        noRecording: Boolean(r.no_recording),
        ...(isDrift(r.drift) ? { drift: r.drift } : {}),
      }),
    );
  };
  return {
    async listStatus(userId) {
      await ready();
      const rows = await sql`
        select ride_id, complete, no_recording, has_power, ftp, efforts_ftp
        from (
          select ride_id,
            (drift->'efforts' is not null
              and ((coalesce(jsonb_exists(drift->'durability', 'ftp'), false)
                and coalesce((drift->>'durabilityRule')::int, 0) = 2)
                or coalesce(jsonb_array_length(drift->'samples'), 0) = 0)
              and lines is not null) as complete,
            coalesce(lines = '[]'::jsonb, false) as no_recording,
            has_power,
            drift->'ftp' as ftp,
            drift->'effortsFtp' as efforts_ftp
          from rider_ride_results where user_id = ${userId}
        ) as status`;
      return rows.map((r) => ({
        id: String(r.ride_id),
        complete: Boolean(r.complete),
        noRecording: Boolean(r.no_recording),
        hasBests: Boolean(r.has_power),
        ftp: orNull(r.ftp),
        effortsFtp: orNull(r.efforts_ftp),
      }));
    },
    async getResult(userId, id) {
      const [one] = await list(userId, undefined, id);
      return one ?? null;
    },
    async listResults(userId, parts) {
      return list(userId, parts);
    },
    async hasResult(userId, id) {
      await ready();
      const rows = await sql`
        select 1 as one from rider_ride_results
        where user_id = ${userId} and ride_id = ${id}`;
      return rows.length > 0;
    },
    async getLines(userId, id) {
      await ready();
      const rows = await sql`
        select lines from rider_ride_results
        where user_id = ${userId} and ride_id = ${id}`;
      const lines = rows[0]?.lines;
      return Array.isArray(lines) && lines.every((l) => typeof l === "string")
        ? lines
        : null;
    },
    async getAnalysis(userId, id) {
      await ready();
      const rows = await sql`
        select analysis, has_power from rider_ride_results
        where user_id = ${userId} and ride_id = ${id}`;
      const r = rows[0];
      return r
        ? { analysis: r.analysis ?? null, hasPower: Boolean(r.has_power) }
        : null;
    },
    async putAnalysis(userId, id, analysis) {
      await ready();
      await sql`
        update rider_ride_results set analysis = ${JSON.stringify(analysis)}::jsonb
        where user_id = ${userId} and ride_id = ${id}`;
    },
    async putResult(userId, row) {
      await ready();
      await sql`
        insert into rider_ride_results
          (user_id, ride_id, started_at, outdoor, has_power, bests, samples,
           power_bands, heart_rate_bands, drift, lines)
        values (${userId}, ${row.id}, ${row.startedAt}, ${row.outdoor},
          ${row.hasPower}, ${JSON.stringify(row.bests)}::jsonb,
          ${JSON.stringify(row.samples)}::jsonb,
          ${JSON.stringify(row.powerBands)}::jsonb,
          ${JSON.stringify(row.heartRateBands)}::jsonb,
          ${JSON.stringify(row.drift ?? null)}::jsonb,
          ${row.lines ? JSON.stringify(row.lines) : null}::jsonb)
        on conflict (user_id, ride_id) do update set
          started_at = excluded.started_at, outdoor = excluded.outdoor,
          has_power = excluded.has_power, bests = excluded.bests,
          samples = excluded.samples, power_bands = excluded.power_bands,
          heart_rate_bands = excluded.heart_rate_bands,
          drift = excluded.drift, lines = excluded.lines,
          analysis = null`;
    },
    async removeResult(userId, id) {
      await ready();
      await sql`
        delete from rider_ride_results
        where user_id = ${userId} and ride_id = ${id}`;
    },
  };
};

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const neonRideSettingsDb = (
  url: string,
  build?: (url: string) => {
    query: (text: string, params?: unknown[]) => Promise<unknown>;
  },
): SettingsDb => {
  const records = neonSettingRecordsDb(url, build);
  return {
    async allSettings(userId) {
      const out: Record<string, { value: unknown; at: number }> = {};
      for (const row of await records.list(userId)) {
        const value = parsed(row.value);
        if (value !== undefined) out[row.key] = { value, at: row.at };
      }
      return out;
    },
    async putSetting() {
      throw new Error("Ride answers only read settings.");
    },
  };
};

export const neonAiToolsDb = (url: string, sql: Sql = neon(url)): AiToolsDb => {
  const ready = once(
    () => sql`create table if not exists rider_ai_tools (
    user_id text not null,
    client_id text not null,
    name text not null default '',
    last_used_at bigint not null,
    removed boolean not null default false,
    primary key (user_id, client_id)
  )`,
  );
  return {
    async list(userId) {
      await ready();
      const rows = await sql`
        select client_id, name, last_used_at from rider_ai_tools
        where user_id = ${userId} and not removed
        order by last_used_at desc`;
      return rows.map((r) => ({
        clientId: String(r.client_id),
        name: String(r.name),
        lastUsedAt: Number(r.last_used_at),
      }));
    },
    async get(userId, clientId) {
      await ready();
      const rows = await sql`
        select name, removed from rider_ai_tools
        where user_id = ${userId} and client_id = ${clientId}`;
      const r = rows[0];
      return r ? { name: String(r.name), removed: r.removed === true } : null;
    },
    async put(userId, tool) {
      await ready();
      await sql`
        insert into rider_ai_tools (user_id, client_id, name, last_used_at)
        values (${userId}, ${tool.clientId}, ${tool.name}, ${tool.lastUsedAt})
        on conflict (user_id, client_id) do update
        set name = excluded.name, last_used_at = excluded.last_used_at
        where not rider_ai_tools.removed`;
    },
    async remove(userId, clientId) {
      await ready();
      const rows = await sql`
        update rider_ai_tools set removed = true
        where user_id = ${userId} and client_id = ${clientId} and not removed
        returning client_id`;
      return rows.length > 0;
    },
  };
};
