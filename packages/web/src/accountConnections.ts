import {
  applySettingsToProfile,
  isSettingKey,
  type LibraryStore,
  type SettingKey,
  type SettingValues,
  settingsOfProfile,
} from "@turbo/core";
import { ACCOUNT_SETTINGS } from "./accountSettings.js";
import {
  SOURCES_KEY as APPLE_SOURCES_KEY,
  USER_KEY as APPLE_USER_KEY,
} from "./appleMusicLink.js";
import { type ConnectionKey, onConnectionChanged } from "./connectionEvents.js";
import {
  isSpotifyTokens,
  SOURCES_KEY as SPOTIFY_SOURCES_KEY,
  KEY as SPOTIFY_TOKENS_KEY,
} from "./spotifyLink.js";
import type { StorageLike } from "./syncRunner.js";
import {
  plainError,
  registerSyncTrigger,
  setSyncStatus,
} from "./syncStatus.js";

type Storage = StorageLike & { removeItem(key: string): void };

const ENDPOINT = "/api/records-settings";

const SETTINGS_SYNC_KEYS = [
  "records:settings",
  "records-outbox:settings",
  "records-outbox:settings.outbox",
  "records-confirmed:settings",
  "settings-sync",
];

export function removeSettingsSyncState(storage: Storage): void {
  for (const key of SETTINGS_SYNC_KEYS)
    try {
      storage.removeItem(key);
    } catch {}
}

const connectionStorage: Record<ConnectionKey, string> = {
  spotifyTokens: SPOTIFY_TOKENS_KEY,
  appleMusicToken: APPLE_USER_KEY,
  spotifySources: SPOTIFY_SOURCES_KEY,
  appleMusicSources: APPLE_SOURCES_KEY,
};
const CONNECTION_KEYS = Object.keys(connectionStorage).filter(
  (k): k is ConnectionKey => k in connectionStorage,
);

const isStringMap = (v: unknown): v is Record<string, string> =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((x) => typeof x === "string");

function readConnection(storage: Storage, key: ConnectionKey): unknown {
  try {
    const raw = storage.getItem(connectionStorage[key]);
    if (raw === null) return null;
    if (key === "appleMusicToken") return raw;
    const v: unknown = JSON.parse(raw);
    if (key === "spotifyTokens") return isSpotifyTokens(v) ? v : null;
    return isStringMap(v) ? v : null;
  } catch {
    return null;
  }
}

function writeConnection(
  storage: Storage,
  key: ConnectionKey,
  value: unknown,
): void {
  try {
    const at = connectionStorage[key];
    if (value === null || value === undefined) {
      if (key === "spotifyTokens" || key === "appleMusicToken")
        storage.removeItem(at);
      else storage.setItem(at, "{}");
    } else if (key === "appleMusicToken") {
      if (typeof value === "string") storage.setItem(at, value);
    } else if (key === "spotifyTokens") {
      if (isSpotifyTokens(value)) storage.setItem(at, JSON.stringify(value));
    } else if (isStringMap(value)) storage.setItem(at, JSON.stringify(value));
  } catch {}
}

export type AccountConnectionKey = ConnectionKey | "intervals";

export async function pullConnections(options: {
  fetcher: typeof fetch;
  token: string;
  storage: Storage;
}): Promise<SettingValues> {
  const response = await options.fetcher(ENDPOINT, {
    headers: { Authorization: `Bearer ${options.token}` },
  });
  if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
  const body: unknown = await response.json();
  const list =
    typeof body === "object" && body !== null && "settings" in body
      ? body.settings
      : null;
  const found: SettingValues = {};
  if (!Array.isArray(list)) return found;
  for (const r of list) {
    if (
      typeof r !== "object" ||
      r === null ||
      !("key" in r) ||
      typeof r.key !== "string" ||
      !isSettingKey(r.key) ||
      !("value" in r)
    )
      continue;
    const key: SettingKey = r.key;
    const connection = CONNECTION_KEYS.find((c) => c === key);
    if (connection) {
      writeConnection(options.storage, connection, r.value);
      found[key] = r.value;
    } else if (key === "intervals" || ACCOUNT_SETTINGS.some((a) => a === key))
      found[key] = r.value;
  }
  return found;
}

export async function pushSetting(options: {
  fetcher: typeof fetch;
  token: string;
  key: AccountConnectionKey;
  value: unknown;
  now?: (() => number) | undefined;
}): Promise<void> {
  const response = await options.fetcher(ENDPOINT, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${options.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      key: options.key,
      value: options.value,
      at: (options.now ?? Date.now)(),
    }),
  });
  if (!response.ok && response.status !== 400 && response.status !== 422)
    throw new Error(`${ENDPOINT} ${response.status}`);
}

export async function pushConnection(options: {
  fetcher: typeof fetch;
  token: string;
  key: ConnectionKey;
  storage: Storage;
  now?: (() => number) | undefined;
}): Promise<void> {
  await pushSetting({
    fetcher: options.fetcher,
    token: options.token,
    key: options.key,
    value: readConnection(options.storage, options.key),
    now: options.now,
  });
}

export interface ConnectionsController {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function startConnectionsAccount(options: {
  store: LibraryStore;
  onApplied: () => Promise<unknown> | undefined;
  onPulled?: (found: SettingValues) => void;
  token: () => Promise<string | null>;
  storage?: Storage;
  fetcher?: typeof fetch;
}): ConnectionsController {
  const storage = options.storage ?? localStorage;
  const fetcher = options.fetcher ?? ((...a) => fetch(...a));
  const raw = options.store;
  const signedToken = async () => {
    try {
      return await options.token();
    } catch {
      return null;
    }
  };
  const trigger = (): void => {
    void (async () => {
      const token = await signedToken();
      if (!token) return;
      setSyncStatus("settings", { phase: "syncing" });
      try {
        const found = await pullConnections({ fetcher, token, storage });
        const profile = await raw.getProfile();
        const mine = settingsOfProfile(profile).intervals;
        if ("intervals" in found && !same(found.intervals, mine)) {
          await raw.putProfile(
            applySettingsToProfile(profile, { intervals: found.intervals }),
          );
        }
        setSyncStatus("settings", {
          phase: "synced",
          lastSyncedAt: Date.now(),
          error: null,
        });
        options.onPulled?.(found);
        await options.onApplied();
      } catch (e) {
        setSyncStatus("settings", { phase: "failed", error: plainError(e) });
      }
    })();
  };
  const push = (key: AccountConnectionKey, value: () => unknown): void => {
    void (async () => {
      const token = await signedToken();
      if (!token) return;
      try {
        await pushSetting({ fetcher, token, key, value: value() });
      } catch {}
    })();
  };
  onConnectionChanged((key) => push(key, () => readConnection(storage, key)));
  const store: LibraryStore = {
    ...raw,
    async putProfile(profile) {
      const before = settingsOfProfile(await raw.getProfile()).intervals;
      await raw.putProfile(profile);
      const after = settingsOfProfile(profile).intervals;
      if (!same(before, after)) push("intervals", () => after ?? null);
    },
  };
  registerSyncTrigger("settings", trigger);
  trigger();
  return { store, trigger };
}
