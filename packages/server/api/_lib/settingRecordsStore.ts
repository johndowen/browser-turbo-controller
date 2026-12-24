import type { SettingRecordsDb } from "./settingRecords.js";

export type QueryFn = (
  text: string,
  params?: unknown[],
) => Promise<Record<string, unknown>[]>;

export const settingRecordsStore = (query: QueryFn): SettingRecordsDb => {
  let ready: Promise<unknown> | undefined;
  const setup = () =>
    (ready ??= query(`create table if not exists rider_setting_records (
    user_id text not null,
    key text not null,
    body text not null,
    at double precision not null,
    primary key (user_id, key)
  )`).catch((e) => {
      ready = undefined;
      throw e;
    }));
  return {
    async list(userId) {
      await setup();
      const rows = await query(
        "select key, body, at from rider_setting_records where user_id = $1",
        [userId],
      );
      return rows.map((r) => ({
        key: String(r.key),
        value: String(r.body),
        at: Number(r.at),
      }));
    },
    async put(userId, row) {
      await setup();
      await query(
        `insert into rider_setting_records (user_id, key, body, at)
        values ($1, $2, $3, $4)
        on conflict (user_id, key) do update
          set body = excluded.body, at = excluded.at`,
        [userId, row.key, row.value, row.at],
      );
    },
    async putAll(userId, rows) {
      if (rows.length === 0) return;
      await setup();
      const newestByKey = new Map<string, (typeof rows)[number]>();
      for (const row of rows) {
        const seen = newestByKey.get(row.key);
        if (!seen || row.at >= seen.at) newestByKey.set(row.key, row);
      }
      const params: unknown[] = [userId];
      const values = [...newestByKey.values()].map((row) => {
        params.push(row.key, row.value, row.at);
        const n = params.length;
        return `($1, $${n - 2}, $${n - 1}, $${n})`;
      });
      await query(
        `insert into rider_setting_records (user_id, key, body, at)
        values ${values.join(", ")}
        on conflict (user_id, key) do update
          set body = excluded.body, at = excluded.at
          where excluded.at >= rider_setting_records.at`,
        params,
      );
    },
  };
};
