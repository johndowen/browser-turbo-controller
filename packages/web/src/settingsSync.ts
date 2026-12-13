import { isSettingKey, type LibraryStore } from "@turbo/core";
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
import { type RunnerOptions, runner, type StorageLike } from "./syncRunner.js";

const ENDPOINT = "/api/records-settings";

export const clearSettingsSyncState = (
  storage: StorageLike & { removeItem(key: string): void },
): void => {
  for (const key of [
    "records:settings",
    "records-outbox:settings.outbox",
    "records-confirmed:settings",
  ])
    try {
      storage.removeItem(key);
    } catch {}
};

const connectionStorage: Record<ConnectionKey, string> = {
  spotifyTokens: SPOTIFY_TOKENS_KEY,
  appleMusicToken: APPLE_USER_KEY,
  spotifySources: SPOTIFY_SOURCES_KEY,
  appleMusicSources: APPLE_SOURCES_KEY,
};
const CONNECTION_KEYS: readonly ConnectionKey[] = [
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
];

const isStringMap = (v: unknown): v is Record<string, string> =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((x) => typeof x === "string");

function readConnection(key: ConnectionKey): unknown {
  try {
    const raw = localStorage.getItem(connectionStorage[key]);
    if (raw === null) return undefined;
    if (key === "appleMusicToken") return raw;
    const v: unknown = JSON.parse(raw);
    if (key === "spotifyTokens") return isSpotifyTokens(v) ? v : undefined;
    return isStringMap(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

function writeConnection(key: ConnectionKey, value: unknown): void {
  try {
    const at = connectionStorage[key];
    if (value === null || value === undefined) {
      if (key === "spotifyTokens" || key === "appleMusicToken")
        localStorage.removeItem(at);
      else localStorage.setItem(at, "{}");
    } else if (key === "appleMusicToken") {
      if (typeof value === "string") localStorage.setItem(at, value);
    } else if (key === "spotifyTokens") {
      if (isSpotifyTokens(value))
        localStorage.setItem(at, JSON.stringify(value));
    } else if (isStringMap(value))
      localStorage.setItem(at, JSON.stringify(value));
  } catch {}
}

type IntervalsConnection = { athleteId: string; apiKey: string };
const isIntervals = (v: unknown): v is IntervalsConnection =>
  typeof v === "object" &&
  v !== null &&
  "athleteId" in v &&
  typeof v.athleteId === "string" &&
  "apiKey" in v &&
  typeof v.apiKey === "string";

const CONNECTION_NAMES: readonly string[] = [...CONNECTION_KEYS, "intervals"];

export async function pullConnections(
  fetcher: typeof fetch,
  store: LibraryStore,
): Promise<boolean> {
  const response = await fetcher(ENDPOINT);
  if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
  const body: unknown = await response.json();
  const list =
    typeof body === "object" && body !== null && "settings" in body
      ? body.settings
      : null;
  if (!Array.isArray(list)) return false;
  let changed = false;
  for (const r of list) {
    if (typeof r !== "object" || r === null || !("key" in r)) continue;
    const key: unknown = r.key;
    if (typeof key !== "string" || !isSettingKey(key)) continue;
    if (!CONNECTION_NAMES.includes(key) || !("value" in r)) continue;
    const value: unknown = r.value ?? null;
    if (key === "intervals") {
      const profile = await store.getProfile();
      if (!profile) continue;
      const next = isIntervals(value)
        ? { athleteId: value.athleteId, apiKey: value.apiKey }
        : undefined;
      if (JSON.stringify(profile.intervals) === JSON.stringify(next)) continue;
      const { intervals: _old, ...rest } = profile;
      await store.putProfile(next ? { ...rest, intervals: next } : rest);
      changed = true;
    } else {
      const k = CONNECTION_KEYS.find((c) => c === key);
      if (!k) continue;
      const before = readConnection(k) ?? null;
      writeConnection(k, value);
      if (JSON.stringify(before) !== JSON.stringify(readConnection(k) ?? null))
        changed = true;
    }
  }
  return changed;
}

export interface SettingsSyncController {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
}

export function startConnectionSync(
  options: RunnerOptions & { store: LibraryStore },
): SettingsSyncController & { stop(): void } {
  const now = options.now ?? Date.now;
  let stopped = false;
  const raw = options.store;
  let fetcher: typeof fetch | null = null;
  let failures = 0;
  const put = async (key: string, value: unknown): Promise<void> => {
    if (stopped || !fetcher) return;
    await fetcher(ENDPOINT, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value, at: now() }),
    });
  };
  const trigger = runner<typeof fetch>(options, {
    kind: "settings",
    sync: {
      sync: async (_userId, server) => {
        if (stopped) return true;
        fetcher = server;
        try {
          if (await pullConnections(server, raw)) await options.onApplied();
          failures = 0;
          return true;
        } catch {
          failures++;
          return false;
        }
      },
      get retryInMs() {
        return Math.min(2 ** failures * 1000, 60_000);
      },
    },
    server: (token, f) => (input, init) =>
      f(input, {
        ...init,
        headers: {
          ...Object.fromEntries(new Headers(init?.headers)),
          Authorization: `Bearer ${token}`,
        },
      }),
  });
  onConnectionChanged((key) => {
    void put(key, readConnection(key) ?? null).catch(() => undefined);
  });
  const store: LibraryStore = {
    ...raw,
    async putProfile(profile) {
      const before = (await raw.getProfile())?.intervals;
      await raw.putProfile(profile);
      if (JSON.stringify(before) !== JSON.stringify(profile.intervals))
        void put("intervals", profile.intervals ?? null).catch(() => undefined);
    },
  };
  trigger();
  return {
    store,
    trigger: (fresh) => {
      if (!stopped) trigger(fresh);
    },
    stop() {
      stopped = true;
      fetcher = null;
      onConnectionChanged(() => undefined);
    },
  };
}
