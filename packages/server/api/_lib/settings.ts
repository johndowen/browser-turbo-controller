import type { Auth } from "./auth.js";
import type { TokenCrypto } from "./tokenCrypto.js";

export const SETTING_KEYS = [
  "ftp",
  "wPrime",
  "riderWeight",
  "thresholdHeartRate",
  "birthYear",
  "compareWith",
  "startingForm",
  "builderMode",
  "genre",
  "coach",
  "intervals",
  "intervalsCalendar",
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
  "seasonPlan",
  "seasonPlanAsked",
  "peakOfferDeclined",
  "rideDebrief",
  "aiToolsAdd",
  "whatsNewSeen",
] as const;
export const SECRET_KEYS: readonly string[] = [
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
];
export const MAX_FUTURE_MS = 60_000;
export const MAX_VALUE_BYTES = 8_000;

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

async function readSettings(
  userId: string,
  db: SettingsDb,
  crypto: TokenCrypto | undefined,
): Promise<Record<string, StoredSetting>> {
  const settings: Record<string, StoredSetting> = {};
  for (const [key, row] of Object.entries(await db.allSettings(userId))) {
    const isEmpty = row.value === null || row.value === undefined;
    if (!SECRET_KEYS.includes(key) || isEmpty) {
      settings[key] = row;
      continue;
    }
    if (!crypto || typeof row.value !== "string") continue;
    let value: unknown;
    try {
      value = JSON.parse(crypto.decrypt(row.value));
    } catch {
      continue;
    }
    settings[key] = { value, at: row.at };
    if (crypto.versionOf(row.value) !== crypto.currentVersion)
      await db.putSetting(userId, key, {
        value: crypto.encrypt(JSON.stringify(value)),
        at: row.at,
      });
  }
  return settings;
}

export async function handleSettings(
  request: {
    method: string;
    authorization: string | undefined;
    body: unknown;
    now: number;
  },
  deps: { auth: Auth; db: SettingsDb; crypto?: TokenCrypto },
): Promise<SettingsResponse> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (!token) return refused;
  const identity = await deps.auth.verify(token);
  if (!identity) return refused;
  try {
    if (request.method === "GET")
      return {
        status: 200,
        body: {
          settings: await readSettings(identity.userId, deps.db, deps.crypto),
        },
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
    let stored: unknown = value ?? null;
    if (SECRET_KEYS.includes(key) && stored !== null) {
      if (!deps.crypto)
        return {
          status: 503,
          body: { error: "Connections are not set up." },
        };
      stored = deps.crypto.encrypt(JSON.stringify(stored));
    }
    const have = (await deps.db.allSettings(identity.userId))[key];
    if (!have || at > have.at)
      await deps.db.putSetting(identity.userId, key, { value: stored, at });
    return { status: 200, body: { ok: true } };
  } catch {
    return { status: 503, body: { error: "The database is unavailable." } };
  }
}
