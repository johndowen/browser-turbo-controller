import { neon } from "@neondatabase/serverless";
import type { AccountBlobs } from "./account.js";
import type { RideBlobs } from "./rides.js";

export type Sql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

const toHex = (data: Uint8Array) => `\\x${Buffer.from(data).toString("hex")}`;
const fromDb = (value: unknown): Uint8Array => {
  if (typeof value === "string")
    return new Uint8Array(Buffer.from(value.replace(/^\\x/, ""), "hex"));
  if (value instanceof Uint8Array) return new Uint8Array(value);
  return new Uint8Array();
};
const comparePathnames = (a: string, b: string) => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export const neonRideFiles = (
  sql: Sql,
  now: () => number = Date.now,
): { rideBlobs: RideBlobs; accountBlobs: AccountBlobs } => {
  let created: Promise<unknown> | undefined;
  const ready = () => {
    created ??= sql`create table if not exists ride_files (
    pathname text primary key,
    data bytea not null,
    uploaded_at bigint not null
  )`.catch((error: unknown) => {
      created = undefined;
      throw error;
    });
    return created;
  };
  const rideBlobs: RideBlobs = {
    async put(pathname, data) {
      await ready();
      await sql`
        insert into ride_files (pathname, data, uploaded_at)
        values (${pathname}, ${toHex(data)}::bytea, ${now()})
        on conflict (pathname)
        do update set data = excluded.data, uploaded_at = excluded.uploaded_at`;
    },
    async get(pathname) {
      await ready();
      const rows = await sql`
        select data from ride_files where pathname = ${pathname}`;
      const row = rows[0];
      return row ? fromDb(row.data) : null;
    },
    async list(prefix = "rides/") {
      await ready();
      const rows = await sql`
        select pathname, uploaded_at from ride_files
        where pathname like ${`${likeEscape(prefix)}%`}`;
      return rows
        .map((r) => ({
          pathname: String(r.pathname),
          uploadedAt: Number(r.uploaded_at),
        }))
        .sort((a, b) => comparePathnames(a.pathname, b.pathname));
    },
    async remove(pathnames) {
      await ready();
      if (pathnames.length === 0) return;
      await sql`delete from ride_files where pathname = any(${pathnames})`;
    },
  };
  const accountBlobs: AccountBlobs = {
    async removeAllFor(userId) {
      await ready();
      const prefix = `rides/${encodeURIComponent(userId)}/`;
      await sql`
        delete from ride_files where pathname like ${`${likeEscape(prefix)}%`}`;
    },
  };
  return { rideBlobs, accountBlobs };
};

export const neonRideFileStore = (url: string) => {
  const client = neon(url);
  const sql: Sql = async (strings, ...values) =>
    (await client(strings, ...values)) as Record<string, unknown>[];
  return neonRideFiles(sql);
};
