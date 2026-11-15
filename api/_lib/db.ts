import { neon } from "@neondatabase/serverless";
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
