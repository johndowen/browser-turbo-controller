import type { Auth } from "./auth.js";

export const SETTING_KEYS = [
  "ftp",
  "riderWeight",
  "thresholdHeartRate",
  "startingForm",
  "builderMode",
  "genre",
] as const;
export const MAX_FUTURE_MS = 60_000;
export const MAX_VALUE_BYTES = 2_000;

export interface StoredSetting {
  readonly value: unknown;
  readonly at: number;
}
export interface SettingsDb {
  allSettings(userId: string): Promise<Record<string, StoredSetting>>;
  putSetting(
    userId: string,
    key: string,
    setting: StoredSetting,
  ): Promise<void>;
}
export interface SettingsResponse {
  readonly status: number;
  readonly body: unknown;
}

const refused = { status: 401, body: { error: "Sign in required." } };

export async function handleSettings(
  request: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: SettingsDb },
): Promise<SettingsResponse> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  try {
    if (request.method === "GET")
      return {
        status: 200,
        body: { settings: await deps.db.allSettings(identity.userId) },
      };
    if (request.method !== "PUT")
      return { status: 405, body: { error: "Not allowed." } };
    const change = request.body;
    if (typeof change !== "object" || change === null)
      return { status: 400, body: { error: "Bad change." } };
    const { key, value, at } = change as Record<string, unknown>;
    if (
      typeof key !== "string" ||
      !(SETTING_KEYS as readonly string[]).includes(key) ||
      typeof at !== "number" ||
      !Number.isFinite(at) ||
      JSON.stringify(value ?? null).length > MAX_VALUE_BYTES
    )
      return { status: 400, body: { error: "Bad change." } };
    if (at > request.now + MAX_FUTURE_MS)
      return { status: 422, body: { error: "That time is in the future." } };
    const have = (await deps.db.allSettings(identity.userId))[key];
    if (!have || at > have.at)
      await deps.db.putSetting(identity.userId, key, {
        value: value ?? null,
        at,
      });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
