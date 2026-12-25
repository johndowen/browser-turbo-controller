import type { Auth } from "./auth.js";
import { SECRET_KEYS, SETTING_KEYS } from "./settings.js";
import type { TokenCrypto } from "./tokenCrypto.js";
import { MAX_FUTURE_MS, type Reply } from "./workouts.js";

const MAX_VALUE_BYTES = 8_000;

export interface SettingRecordRow {
  readonly key: string;
  readonly value: string;
  readonly at: number;
}
export interface SettingRecordsDb {
  list(userId: string): Promise<SettingRecordRow[]>;
  put(userId: string, row: SettingRecordRow): Promise<void>;
  putAll?(userId: string, rows: SettingRecordRow[]): Promise<void>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleSettingRecords(
  request: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: SettingRecordsDb; crypto?: TokenCrypto },
): Promise<Reply> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  const { userId } = identity;
  const crypto = deps.crypto;
  try {
    if (request.method === "GET") {
      const settings: { key: string; value: unknown; at: number }[] = [];
      for (const row of await deps.db.list(userId)) {
        let value: unknown;
        try {
          value = JSON.parse(row.value);
          if (SECRET_KEYS.includes(row.key) && value !== null) {
            if (!crypto || typeof value !== "string") continue;
            value = JSON.parse(crypto.decrypt(value));
          }
        } catch {
          continue;
        }
        settings.push({ key: row.key, value, at: row.at });
      }
      return { status: 200, body: { settings } };
    }
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const c = request.body;
    if (!isRecord(c)) return { status: 400, body: { error: "Bad Setting." } };
    const batch = c.settings;
    const single = !Array.isArray(batch);
    const items: unknown[] = single ? [c] : batch;
    if (!single && items.length === 0)
      return { status: 400, body: { error: "Bad Setting." } };
    const rows: SettingRecordRow[] = [];
    for (const item of items) {
      if (!isRecord(item))
        return { status: 400, body: { error: "Bad Setting." } };
      const { key, value, at } = item;
      if (
        typeof key !== "string" ||
        !(SETTING_KEYS as readonly string[]).includes(key) ||
        typeof at !== "number" ||
        !Number.isFinite(at) ||
        JSON.stringify(value ?? null).length > MAX_VALUE_BYTES
      )
        return { status: 400, body: { error: "Bad Setting." } };
      if (at > request.now + MAX_FUTURE_MS)
        return { status: 422, body: { error: "That time is in the future." } };
      let stored: unknown = value ?? null;
      if (SECRET_KEYS.includes(key) && stored !== null) {
        if (!crypto)
          return {
            status: 503,
            body: { error: "Connections are not set up." },
          };
        stored = crypto.encrypt(JSON.stringify(stored));
      }
      rows.push({ key, value: JSON.stringify(stored), at });
    }
    if (new Set(rows.map((r) => r.key)).size !== rows.length)
      return { status: 400, body: { error: "Bad Setting." } };
    const first = rows[0];
    if (single && first && deps.db.putAll) {
      await deps.db.putAll(userId, rows);
      return { status: 200, body: { ok: true } };
    }
    if (single && first) {
      const have = (await deps.db.list(userId)).find(
        (r) => r.key === first.key,
      );
      if (!have || first.at >= have.at) await deps.db.put(userId, first);
      return { status: 200, body: { ok: true } };
    }
    if (deps.db.putAll) await deps.db.putAll(userId, rows);
    else {
      const have = await deps.db.list(userId);
      for (const row of rows) {
        const h = have.find((r) => r.key === row.key);
        if (!h || row.at >= h.at) await deps.db.put(userId, row);
      }
    }
    const stored = await deps.db.list(userId);
    const settings: { key: string; value: unknown; at: number }[] = [];
    for (const row of rows) {
      const r = stored.find((x) => x.key === row.key);
      if (!r) continue;
      let value: unknown;
      try {
        value = JSON.parse(r.value);
        if (SECRET_KEYS.includes(r.key) && value !== null) {
          if (!crypto || typeof value !== "string") continue;
          value = JSON.parse(crypto.decrypt(value));
        }
      } catch {
        continue;
      }
      settings.push({ key: r.key, value, at: r.at });
    }
    return { status: 200, body: { settings } };
  } catch {
    return { status: 503, body: { error: "The store is unavailable." } };
  }
}
