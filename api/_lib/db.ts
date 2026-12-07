import { neon } from "@neondatabase/serverless";
import type { AccountDb } from "./account.js";
import type { DailyFitnessDb } from "./dailyFitness.js";
import type { PlanRecordsDb } from "./planRecords.js";
import type { PlansDb } from "./plans.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type { RidesDb } from "./rides.js";
import type { SettingRecordsDb } from "./settingRecords.js";
import type { SettingsDb } from "./settings.js";
import type { WorkoutRecordsDb } from "./workoutRecords.js";
import type { WorkoutsDb } from "./workouts.js";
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

export const neonWorkoutsDb = (url: string): WorkoutsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_workouts (
    user_id text not null,
    id text not null,
    deleted boolean not null default false,
    name text not null default '',
    body text not null default '',
    at double precision not null,
    primary key (user_id, id)
  )`;
  return {
    async allWorkouts(userId) {
      await ready;
      const rows = await sql`
        select id, deleted, name, body, at from rider_workouts
        where user_id = ${userId}`;
      return rows.map((r) => ({
        id: String(r.id),
        deleted: Boolean(r.deleted),
        name: String(r.name),
        text: String(r.body),
        at: Number(r.at),
      }));
    },
    async putWorkout(userId, row) {
      await ready;
      await sql`
        insert into rider_workouts (user_id, id, deleted, name, body, at)
        values (${userId}, ${row.id}, ${row.deleted}, ${row.name}, ${row.text}, ${row.at})
        on conflict (user_id, id) do update
          set deleted = excluded.deleted, name = excluded.name,
              body = excluded.body, at = excluded.at
          where rider_workouts.at < excluded.at`;
    },
    async purgeMarkers(before) {
      await ready;
      const rows = await sql`
        delete from rider_workouts where deleted and at < ${before}
        returning id`;
      return rows.length;
    },
  };
};

export const neonPlansDb = (url: string): PlansDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_plans (
    user_id text not null,
    id text not null,
    deleted boolean not null default false,
    name text not null default '',
    body text not null default '',
    load double precision,
    at double precision not null,
    primary key (user_id, id)
  )`;
  return {
    async allPlans(userId) {
      await ready;
      const rows = await sql`
        select id, deleted, name, body, load, at from rider_plans
        where user_id = ${userId}`;
      return rows.map((r) => ({
        id: String(r.id),
        deleted: Boolean(r.deleted),
        name: String(r.name),
        text: String(r.body),
        load: r.load === null ? null : Number(r.load),
        at: Number(r.at),
      }));
    },
    async putPlan(userId, row) {
      await ready;
      await sql`
        insert into rider_plans (user_id, id, deleted, name, body, load, at)
        values (${userId}, ${row.id}, ${row.deleted}, ${row.name}, ${row.text}, ${row.load}, ${row.at})
        on conflict (user_id, id) do update
          set deleted = excluded.deleted, name = excluded.name,
              body = excluded.body, load = excluded.load, at = excluded.at
          where rider_plans.at < excluded.at`;
    },
    async purgePlanMarkers(before) {
      await ready;
      const rows = await sql`
        delete from rider_plans where deleted and at < ${before}
        returning id`;
      return rows.length;
    },
  };
};

export const neonRidesDb = (url: string): RidesDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_rides (
    user_id text not null,
    id text not null,
    started_at double precision not null,
    duration_seconds double precision not null,
    load double precision,
    source text not null,
    name text not null,
    pointer text not null,
    primary key (user_id, id)
  )`;
  const deletedReady = sql`create table if not exists rider_deleted_rides (
    user_id text not null,
    id text not null,
    at double precision not null,
    primary key (user_id, id)
  )`;
  const toRow = (r: Record<string, unknown>) => ({
    id: String(r.id),
    startedAt: Number(r.started_at),
    durationSeconds: Number(r.duration_seconds),
    load: r.load === null ? null : Number(r.load),
    source: String(r.source),
    name: String(r.name),
    pointer: String(r.pointer),
  });
  return {
    async listRides(userId) {
      await ready;
      const rows = await sql`
        select id, started_at, duration_seconds, load, source, name, pointer
        from rider_rides where user_id = ${userId}`;
      return rows.map(toRow);
    },
    async getRide(userId, id) {
      await ready;
      const rows = await sql`
        select id, started_at, duration_seconds, load, source, name, pointer
        from rider_rides where user_id = ${userId} and id = ${id}`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    async insertRide(userId, row) {
      await ready;
      await sql`
        insert into rider_rides
          (user_id, id, started_at, duration_seconds, load, source, name, pointer)
        values (${userId}, ${row.id}, ${row.startedAt}, ${row.durationSeconds},
          ${row.load}, ${row.source}, ${row.name}, ${row.pointer})
        on conflict (user_id, id) do nothing`;
    },
    async deleteRide(userId, id) {
      await ready;
      await sql`delete from rider_rides where user_id = ${userId} and id = ${id}`;
    },
    async markDeleted(userId, id, at) {
      await deletedReady;
      await sql`
        insert into rider_deleted_rides (user_id, id, at)
        values (${userId}, ${id}, ${at})
        on conflict (user_id, id) do nothing`;
    },
    async listDeleted(userId) {
      await deletedReady;
      const rows = await sql`
        select id from rider_deleted_rides where user_id = ${userId}`;
      return rows.map((r) => String(r.id));
    },
    async allPointers() {
      await ready;
      const rows = await sql`select pointer from rider_rides`;
      return rows.map((r) => String(r.pointer));
    },
  };
};

const RIDER_TABLES = [
  "rider_settings",
  "rider_setting_records",
  "rider_workouts",
  "rider_plans",
  "rider_rides",
  "rider_deleted_rides",
  "riders",
] as const;

export const neonAccountDb = (url: string): AccountDb => {
  const sql = neon(url);
  return {
    async deleteRider(userId) {
      for (const table of RIDER_TABLES) {
        const found = await sql`select to_regclass(${table}) as t`;
        if (found[0]?.t === null) continue;
        await sql.query(`delete from ${table} where user_id = $1`, [userId]);
      }
    },
  };
};

export const neonRideRecordsDb = (url: string): RideRecordsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_ride_records (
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
    seq integer not null default 0,
    primary key (user_id, id)
  )`;
  const upgraded = ready.then(
    () =>
      sql`alter table rider_ride_records add column if not exists seq integer not null default 0`,
  );
  const upgradedSummary = upgraded.then(
    () =>
      sql`alter table rider_ride_records add column if not exists summary jsonb`,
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
      await upgradedSummary;
      const rows = await sql`
        select * from rider_ride_records where user_id = ${userId}`;
      return rows.map(toRow);
    },
    async getRecord(userId, id) {
      await upgradedSummary;
      const rows = await sql`
        select * from rider_ride_records
        where user_id = ${userId} and id = ${id}`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    async putRecord(userId, row) {
      await upgradedSummary;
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

export const neonWorkoutRecordsDb = (url: string): WorkoutRecordsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_workout_records (
    user_id text not null,
    id text not null,
    name text not null,
    body text not null,
    at double precision not null,
    primary key (user_id, id)
  )`;
  return {
    async list(userId) {
      await ready;
      const rows = await sql`
        select id, name, body, at from rider_workout_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        text: String(r.body),
        at: Number(r.at),
      }));
    },
    async put(userId, row) {
      await ready;
      await sql`
        insert into rider_workout_records (user_id, id, name, body, at)
        values (${userId}, ${row.id}, ${row.name}, ${row.text}, ${row.at})
        on conflict (user_id, id) do update set
          name = excluded.name, body = excluded.body, at = excluded.at`;
    },
    async remove(userId, id) {
      await ready;
      await sql`
        delete from rider_workout_records
        where user_id = ${userId} and id = ${id}`;
    },
  };
};

export const neonPlanRecordsDb = (url: string): PlanRecordsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_plan_records (
    user_id text not null,
    date text not null,
    name text not null,
    body text not null,
    load double precision,
    at double precision not null,
    primary key (user_id, date)
  )`;
  return {
    async list(userId) {
      await ready;
      const rows = await sql`
        select date, name, body, load, at from rider_plan_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        date: String(r.date),
        name: String(r.name),
        text: String(r.body),
        load: r.load === null ? null : Number(r.load),
        at: Number(r.at),
      }));
    },
    async put(userId, row) {
      await ready;
      await sql`
        insert into rider_plan_records (user_id, date, name, body, load, at)
        values (${userId}, ${row.date}, ${row.name}, ${row.text}, ${row.load}, ${row.at})
        on conflict (user_id, date) do update set
          name = excluded.name, body = excluded.body,
          load = excluded.load, at = excluded.at`;
    },
    async remove(userId, date) {
      await ready;
      await sql`
        delete from rider_plan_records
        where user_id = ${userId} and date = ${date}`;
    },
  };
};

export const neonSettingRecordsDb = (url: string): SettingRecordsDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_setting_records (
    user_id text not null,
    key text not null,
    body text not null,
    at double precision not null,
    primary key (user_id, key)
  )`;
  return {
    async list(userId) {
      await ready;
      const rows = await sql`
        select key, body, at from rider_setting_records
        where user_id = ${userId}`;
      return rows.map((r) => ({
        key: String(r.key),
        value: String(r.body),
        at: Number(r.at),
      }));
    },
    async put(userId, row) {
      await ready;
      await sql`
        insert into rider_setting_records (user_id, key, body, at)
        values (${userId}, ${row.key}, ${row.value}, ${row.at})
        on conflict (user_id, key) do update
          set body = excluded.body, at = excluded.at`;
    },
  };
};

export const neonDailyFitnessDb = (url: string): DailyFitnessDb => {
  const sql = neon(url);
  const ready = sql`create table if not exists rider_daily_fitness (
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
  )`;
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
      await ready;
      const rows = await sql`
        select * from rider_daily_fitness
        where user_id = ${userId} and day >= ${from} and day <= ${to}
        order by day`;
      return rows.map(toRow);
    },
    async before(userId, day) {
      await ready;
      const rows = await sql`
        select * from rider_daily_fitness
        where user_id = ${userId} and day < ${day}
        order by day desc limit 1`;
      return rows[0] ? toRow(rows[0]) : null;
    },
    async count(userId) {
      await ready;
      const rows = await sql`
        select count(*)::int as n from rider_daily_fitness
        where user_id = ${userId}`;
      return Number(rows[0]?.n ?? 0);
    },
    async replaceFrom(userId, day, rows) {
      await ready;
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
