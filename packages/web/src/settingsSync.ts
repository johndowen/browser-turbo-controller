import type { Genre } from "@turbo/core";
import {
  applySettingsToProfile,
  changedSettings,
  emptySyncState,
  GENRES,
  isSettingKey,
  type LibraryStore,
  type LocalSettings,
  type RemoteSetting,
  type SettingChange,
  type SettingKey,
  type SettingsServer,
  SettingsSync,
  type SettingValues,
  type SyncState,
  type SyncStateStore,
  settingsOfProfile,
} from "@turbo/core";
import { type AuthClient, accountEnabled, loadAuth } from "./auth.js";
import { onGenreSaved, saveGenre, storedGenre } from "./spotifyLink.js";

const STATE_KEY = "settings-sync";

export const localStorageSyncState = (): SyncStateStore => ({
  load(): SyncState {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null");
      if (typeof v === "object" && v !== null)
        return {
          stamps:
            "stamps" in v && typeof v.stamps === "object" && v.stamps
              ? v.stamps
              : emptySyncState.stamps,
          outbox:
            "outbox" in v && Array.isArray(v.outbox)
              ? v.outbox
              : emptySyncState.outbox,
          merged:
            "merged" in v && typeof v.merged === "string" ? v.merged : null,
        };
    } catch {}
    return emptySyncState;
  },
  save(state) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {}
  },
});

export const httpSettingsServer = (
  token: string,
  fetcher: typeof fetch = fetch,
): SettingsServer => {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async push(change: SettingChange) {
      const response = await fetcher("/api/settings", {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (response.status === 422 || response.status === 400) return "rejected";
      if (!response.ok) throw new Error(`settings ${response.status}`);
      return "accepted";
    },
    async pull() {
      const response = await fetcher("/api/settings", { headers });
      if (!response.ok) throw new Error(`settings ${response.status}`);
      const body: unknown = await response.json();
      const out: Partial<Record<SettingKey, RemoteSetting>> = {};
      const settings =
        typeof body === "object" && body !== null && "settings" in body
          ? body.settings
          : null;
      if (typeof settings !== "object" || settings === null) return out;
      for (const [key, row] of Object.entries(settings))
        if (
          isSettingKey(key) &&
          typeof row === "object" &&
          row !== null &&
          "at" in row &&
          typeof row.at === "number"
        )
          out[key] = { value: "value" in row ? row.value : null, at: row.at };
      return out;
    },
  };
};

const validGenre = (v: unknown): Genre | "off" | null =>
  v === "off" ? "off" : (GENRES.find((g) => g === v) ?? null);

export interface SettingsSyncController {
  readonly store: LibraryStore;
  trigger(fresh?: boolean): void;
}

export function startSettingsSync(options: {
  store: LibraryStore;
  onApplied: () => void;
  now?: () => number;
  load?: () => Promise<AuthClient>;
  fetcher?: typeof fetch;
  enabled?: () => boolean;
}): SettingsSyncController {
  const now = options.now ?? Date.now;
  const load = options.load ?? loadAuth;
  const enabled = options.enabled ?? accountEnabled;
  const raw = options.store;
  const local: LocalSettings = {
    async read() {
      const values: SettingValues = settingsOfProfile(await raw.getProfile());
      const genre = storedGenre();
      if (genre !== undefined) values.genre = genre;
      return values;
    },
    async apply(values) {
      if ("genre" in values) {
        const genre = validGenre(values.genre);
        if (genre) saveGenre(genre, true);
      }
      if (Object.keys(values).some((k) => k !== "genre"))
        await raw.putProfile(
          applySettingsToProfile(await raw.getProfile(), values),
        );
      options.onApplied();
    },
  };
  const sync = new SettingsSync({
    state: localStorageSyncState(),
    local,
    now,
  });
  let auth: Promise<AuthClient | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const trigger = (fresh = false) => {
    if (!enabled()) return;
    if (fresh) auth = null;
    auth ??= load().then(
      (a) => a,
      () => null,
    );
    clearTimeout(timer);
    void run();
  };
  const run = async () => {
    try {
      const client = await auth;
      const userId = client?.user()?.id;
      const token = userId ? await client?.token() : null;
      if (!userId || !token) return;
      const ok = await sync.sync(
        userId,
        httpSettingsServer(token, options.fetcher),
      );
      if (!ok) timer = setTimeout(() => trigger(), sync.retryInMs);
    } catch {
      timer = setTimeout(() => trigger(), sync.retryInMs);
    }
  };
  const edited = (changes: SettingValues) => {
    sync.edited(changes);
    trigger();
  };
  onGenreSaved((genre) => edited({ genre }));
  const regain = () => {
    if (document.visibilityState === "visible") trigger();
  };
  document.addEventListener("visibilitychange", regain);
  window.addEventListener("focus", regain);
  window.addEventListener("online", regain);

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
