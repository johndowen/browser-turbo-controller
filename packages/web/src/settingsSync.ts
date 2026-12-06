import type { Genre } from "@turbo/core";
import {
  applySettingsToProfile,
  changedSettings,
  createSettingsModule,
  type DeviceStore,
  GENRES,
  isSettingKey,
  type LibraryStore,
  type RecordsSettingClient,
  type SettingRecord,
  type SettingValues,
  SYNCED_SETTINGS,
  settingsOfProfile,
} from "@turbo/core";
import {
  SOURCES_KEY as APPLE_SOURCES_KEY,
  USER_KEY as APPLE_USER_KEY,
} from "./appleMusicLink.js";
import { type ConnectionKey, onConnectionChanged } from "./connectionEvents.js";
import {
  isSpotifyTokens,
  onGenreSaved,
  SOURCES_KEY as SPOTIFY_SOURCES_KEY,
  KEY as SPOTIFY_TOKENS_KEY,
  saveGenre,
  storedGenre,
} from "./spotifyLink.js";
import {
  isOutboxDelete,
  type RunnerOptions,
  readList,
  readSnapshot,
  runner,
  type StorageLike,
  writeJson,
} from "./workoutSync.js";

const ENDPOINT = "/api/records-settings";

const isSettingRecord = (r: unknown): r is SettingRecord =>
  typeof r === "object" &&
  r !== null &&
  "key" in r &&
  typeof r.key === "string" &&
  isSettingKey(r.key) &&
  "at" in r &&
  typeof r.at === "number";

const settingDevice = (storage: StorageLike): DeviceStore<SettingRecord> => ({
  load: async (kind) => readList(storage, `records:${kind}`, isSettingRecord),
  save: async (kind, records) => writeJson(storage, `records:${kind}`, records),
  outbox: {
    load: async (key) =>
      readList(storage, `records-outbox:${key}`, isOutboxDelete),
    save: async (key, entries) =>
      writeJson(storage, `records-outbox:${key}`, entries),
  },
  confirmed: {
    load: async (kind) => readSnapshot(storage, `records-confirmed:${kind}`),
    save: async (kind, snapshot) =>
      writeJson(storage, `records-confirmed:${kind}`, snapshot),
  },
});

const httpRecordsSettings = (
  token: string,
  fetcher: typeof fetch,
): RecordsSettingClient => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async list() {
      const response = await fetcher(ENDPOINT, { headers });
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
      const body: unknown = await response.json();
      const list =
        typeof body === "object" && body !== null && "settings" in body
          ? body.settings
          : null;
      return Array.isArray(list) ? list.filter(isSettingRecord) : [];
    },
    async upload(setting) {
      const response = await fetcher(ENDPOINT, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(setting),
      });
      if (response.status === 422 || response.status === 400) return;
      if (!response.ok) throw new Error(`${ENDPOINT} ${response.status}`);
    },
  };
};

const byKey = ([a]: [string, unknown], [b]: [string, unknown]): number => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

const canonical = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x: unknown) =>
    typeof x === "object" && x !== null && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(byKey))
      : x,
  );

const validGenre = (v: unknown): Genre | "off" | null =>
  v === "off" ? "off" : (GENRES.find((g) => g === v) ?? null);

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

export interface SettingsSyncController {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
}

export function startSettingsSync(
  options: RunnerOptions & { store: LibraryStore; storage?: StorageLike },
): SettingsSyncController {
  const now = options.now ?? Date.now;
  const raw = options.store;
  let applying = false;
  const readLocal = async (): Promise<SettingValues> => {
    const values: SettingValues = settingsOfProfile(await raw.getProfile());
    const genre = storedGenre();
    if (genre !== undefined) values.genre = genre;
    for (const key of CONNECTION_KEYS) {
      const v = readConnection(key);
      if (v !== undefined) values[key] = v;
    }
    return values;
  };
  const applyLocal = async (values: SettingValues): Promise<void> => {
    if ("genre" in values) {
      const genre = validGenre(values.genre);
      if (genre) saveGenre(genre, true);
    }
    applying = true;
    for (const key of CONNECTION_KEYS)
      if (key in values) writeConnection(key, values[key]);
    applying = false;
    const profileKeys = Object.keys(values).filter(
      (k) => k !== "genre" && !CONNECTION_KEYS.some((c) => c === k),
    );
    if (profileKeys.length > 0)
      await raw.putProfile(
        applySettingsToProfile(await raw.getProfile(), values),
      );
  };
  let current: RecordsSettingClient | null = null;
  const active = (): RecordsSettingClient => {
    if (!current) throw new Error("Settings sync has no records client");
    return current;
  };
  const pulled = new Map<string, string>();
  const engine = createSettingsModule({
    device: settingDevice(options.storage ?? localStorage),
    records: {
      async list() {
        const rows = await active().list();
        pulled.clear();
        for (const r of rows) pulled.set(r.key, canonical([r.value, r.at]));
        return rows;
      },
      async upload(s) {
        if (pulled.get(s.key) === canonical([s.value, s.at])) return;
        await active().upload(s);
      },
    },
  });
  let queue: Promise<unknown> = Promise.resolve();
  let failures = 0;
  const inQueue = <R>(work: () => Promise<R>): Promise<R> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const noticeLocal = async (): Promise<void> => {
    const held = new Map((await engine.list()).map((r) => [r.key, r]));
    const local = await readLocal();
    for (const key of SYNCED_SETTINGS) {
      const have = held.get(key);
      const mine = local[key] ?? null;
      if (have ? canonical(have.value) !== canonical(mine) : mine !== null)
        await engine.save({ key, value: mine, at: now() });
    }
  };
  const reconcile = (server: RecordsSettingClient): Promise<boolean> =>
    inQueue(async () => {
      current = server;
      try {
        if ((await engine.list()).length === 0) {
          await engine.sync();
          await applyHeld();
        }
        await noticeLocal();
        await engine.sync();
        await applyHeld();
        failures = 0;
        return true;
      } catch {
        failures++;
        return false;
      }
    });
  const applyHeld = async (): Promise<void> => {
    const local = await readLocal();
    const incoming: SettingValues = {};
    for (const r of await engine.list())
      if (canonical(r.value) !== canonical(local[r.key] ?? null))
        incoming[r.key] = r.value;
    if (Object.keys(incoming).length > 0) {
      await applyLocal(incoming);
      await options.onApplied();
    }
  };
  const trigger = runner<RecordsSettingClient>(options, {
    kind: "settings",
    sync: {
      sync: (_userId, server) => reconcile(server),
      get retryInMs() {
        return Math.min(2 ** failures * 1000, 60_000);
      },
    },
    server: (token, fetcher) => httpRecordsSettings(token, fetcher),
  });
  const edited = (changes: SettingValues) => {
    void inQueue(async () => {
      const at = now();
      for (const key of SYNCED_SETTINGS)
        if (key in changes)
          await engine.save({ key, value: changes[key] ?? null, at });
    }).then(() => trigger());
  };
  onGenreSaved((genre) => edited({ genre }));
  onConnectionChanged((key) => {
    if (applying) return;
    edited({ [key]: readConnection(key) ?? null });
  });
  const store: LibraryStore = {
    ...raw,
    async putProfile(profile) {
      const before = settingsOfProfile(await raw.getProfile());
      await raw.putProfile(profile);
      const changes = changedSettings(before, settingsOfProfile(profile));
      if (Object.keys(changes).length > 0) edited(changes);
    },
  };
  trigger();
  return { store, trigger };
}
