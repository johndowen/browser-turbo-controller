import { neon } from "@neondatabase/serverless";
import type { MessageStore } from "../../packages/core/src/handshake.js";

const create = `create table if not exists handshake_messages (
  key text primary key,
  value text not null,
  expires_at bigint not null
)`;

export const neonMessageStore = (
  url: string,
  now: () => number = Date.now,
): MessageStore & { purgeExpired(): Promise<void> } => {
  const sql = neon(url);
  return {
    async put(key, value, ttlSeconds) {
      await sql.query(create);
      await sql.query(
        `insert into handshake_messages (key, value, expires_at) values ($1, $2, $3)
         on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at`,
        [key, value, now() + ttlSeconds * 1000],
      );
    },
    async get(key) {
      await sql.query(create);
      const rows = await sql.query(
        "select value from handshake_messages where key = $1 and expires_at > $2",
        [key, now()],
      );
      const value = rows[0]?.value;
      return typeof value === "string" ? value : null;
    },
    async delete(key) {
      await sql.query(create);
      await sql.query("delete from handshake_messages where key = $1", [key]);
    },
    async purgeExpired() {
      await sql.query(create);
      await sql.query("delete from handshake_messages where expires_at <= $1", [
        now(),
      ]);
    },
  };
};
