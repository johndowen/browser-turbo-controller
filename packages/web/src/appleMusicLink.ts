import {
  AppleMusicError,
  type AppleMusicLink,
  type AppleMusicPlaylistRef,
  type AppleMusicTokenStore,
  type MusicSourceStore,
  type TokenPlayer,
  type Track,
} from "@turbo/core";
import { announceConnection } from "./connectionEvents.js";
import { riderKey } from "./riderSettingsKey.js";

const configuredToken: unknown = import.meta.env?.VITE_APPLE_MUSIC_TOKEN;
const APPLE_MUSIC_DEVELOPER_TOKEN: string =
  typeof configuredToken === "string" ? configuredToken : "";

export const USER_KEY = "apple-music-sign-in";
export const SOURCES_KEY = "apple-music-sources";
const SCRIPT_URL = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
const LOAD_WAIT_MS = 10_000;
const PAGE_LIMIT = 100;
const MAX_PAGES = 20;
const CATALOG_BATCH = 100;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

interface MusicKitInstance {
  isAuthorized: boolean;
  volume: number;
  authorize(): Promise<unknown>;
  unauthorize(): Promise<unknown>;
  setQueue(options: { song: string; startPlaying: boolean }): Promise<unknown>;
  play(): Promise<unknown>;
  pause(): unknown;
  seekToTime(seconds: number): Promise<unknown>;
  api: {
    music(path: string, query?: Record<string, string>): Promise<unknown>;
  };
}

interface MusicKitGlobal {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
  }): Promise<unknown>;
}

const isMusicKitGlobal = (v: unknown): v is MusicKitGlobal =>
  isRecord(v) && typeof v.configure === "function";

const isInstance = (v: unknown): v is MusicKitInstance =>
  isRecord(v) &&
  typeof v.authorize === "function" &&
  typeof v.setQueue === "function" &&
  isRecord(v.api) &&
  typeof v.api.music === "function";

function loadScript(): Promise<MusicKitGlobal> {
  const present: unknown = Reflect.get(window, "MusicKit");
  if (isMusicKitGlobal(present)) return Promise.resolve(present);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new AppleMusicError("unavailable")),
      LOAD_WAIT_MS,
    );
    document.addEventListener(
      "musickitloaded",
      () => {
        window.clearTimeout(timer);
        const loaded: unknown = Reflect.get(window, "MusicKit");
        if (isMusicKitGlobal(loaded)) resolve(loaded);
        else reject(new AppleMusicError("unavailable"));
      },
      { once: true },
    );
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      reject(new AppleMusicError("unavailable"));
    };
    document.head.append(script);
  });
}

let instance: Promise<MusicKitInstance> | null = null;

function musicKit(developerToken: string): Promise<MusicKitInstance> {
  if (!developerToken)
    return Promise.reject(new AppleMusicError("not-configured"));
  instance ??= (async () => {
    const kit = await loadScript();
    const configured = await kit.configure({
      developerToken,
      app: { name: "Turbo", build: "1" },
    });
    if (!isInstance(configured)) throw new AppleMusicError("unavailable");
    return configured;
  })().catch((e: unknown) => {
    instance = null;
    throw e;
  });
  return instance;
}

const errorText = (e: unknown): string => {
  if (!isRecord(e)) return String(e);
  return [e.errorCode, e.name, e.message, e.status]
    .filter((v) => typeof v === "string" || typeof v === "number")
    .join(" ");
};

export function appleMusicErrorFrom(e: unknown): AppleMusicError {
  if (e instanceof AppleMusicError) return e;
  const text = errorText(e).toUpperCase();
  if (text.includes("SUBSCRIPTION"))
    return new AppleMusicError("no-subscription");
  if (
    text.includes("UNAUTHORIZED") ||
    text.includes("AUTHORIZATION") ||
    text.includes("ACCESS_DENIED") ||
    /\b40[13]\b/.test(text)
  )
    return new AppleMusicError("rejected");
  return new AppleMusicError("unavailable");
}

const rows = (body: unknown): unknown[] => {
  const outer = isRecord(body) && isRecord(body.data) ? body.data : body;
  return isRecord(outer) && Array.isArray(outer.data) ? outer.data : [];
};

const hasNext = (body: unknown): boolean => {
  const outer = isRecord(body) && isRecord(body.data) ? body.data : body;
  return isRecord(outer) && typeof outer.next === "string";
};

export function trackFrom(row: unknown): Track | null {
  if (!isRecord(row) || typeof row.id !== "string") return null;
  const attributes = isRecord(row.attributes) ? row.attributes : {};
  const millis = attributes.durationInMillis;
  if (typeof millis !== "number" || millis <= 0) return null;
  const play = isRecord(attributes.playParams) ? attributes.playParams : {};
  const id = typeof play.catalogId === "string" ? play.catalogId : row.id;
  return { id, durationSeconds: Math.round(millis / 1000) };
}

const nameFrom = (body: unknown): string => {
  const first = rows(body)[0];
  const attributes =
    isRecord(first) && isRecord(first.attributes) ? first.attributes : {};
  return typeof attributes.name === "string" ? attributes.name : "Playlist";
};

const playlistPath = (ref: AppleMusicPlaylistRef) =>
  ref.kind === "library"
    ? `/v1/me/library/playlists/${encodeURIComponent(ref.id)}`
    : `/v1/catalog/{{storefrontId}}/playlists/${encodeURIComponent(ref.id)}`;

export function browserAppleMusicLink(
  developerToken = APPLE_MUSIC_DEVELOPER_TOKEN,
): AppleMusicLink {
  const call = async (path: string, query?: Record<string, string>) => {
    const kit = await musicKit(developerToken);
    try {
      return await kit.api.music(path, query);
    } catch (e) {
      throw appleMusicErrorFrom(e);
    }
  };
  return {
    async authorize() {
      const kit = await musicKit(developerToken);
      let token: unknown;
      try {
        token = await kit.authorize();
      } catch (e) {
        const error = appleMusicErrorFrom(e);
        throw error.kind === "unavailable"
          ? error
          : new AppleMusicError("denied");
      }
      if (typeof token !== "string" || !token)
        throw new AppleMusicError("denied");
      return token;
    },
    async unauthorize() {
      const kit = await musicKit(developerToken);
      await kit.unauthorize();
    },
    async catalogSongs(ids) {
      const tracks: Track[] = [];
      for (let i = 0; i < ids.length; i += CATALOG_BATCH) {
        const body = await call("/v1/catalog/{{storefrontId}}/songs", {
          ids: ids.slice(i, i + CATALOG_BATCH).join(","),
        });
        for (const row of rows(body)) {
          const track = trackFrom(row);
          if (track) tracks.push(track);
        }
      }
      return tracks;
    },
    async playlist(_userToken, ref) {
      const path = playlistPath(ref);
      const name = nameFrom(await call(path));
      const tracks: Track[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const body = await call(`${path}/tracks`, {
          limit: String(PAGE_LIMIT),
          offset: String(page * PAGE_LIMIT),
        });
        for (const row of rows(body)) {
          const track = trackFrom(row);
          if (track) tracks.push(track);
        }
        if (!hasNext(body)) break;
      }
      return { name, tracks };
    },
  };
}

export function browserAppleMusicPlayer(
  developerToken = APPLE_MUSIC_DEVELOPER_TOKEN,
): TokenPlayer {
  const run = async (action: (kit: MusicKitInstance) => Promise<unknown>) => {
    const kit = await musicKit(developerToken);
    try {
      await action(kit);
    } catch (e) {
      throw appleMusicErrorFrom(e);
    }
  };
  return {
    play: (_token, trackId, offsetSeconds) =>
      run(async (kit) => {
        if (!kit.isAuthorized) throw new AppleMusicError("rejected");
        await kit.setQueue({ song: trackId, startPlaying: false });
        await kit.play();
        if (offsetSeconds > 0) await kit.seekToTime(offsetSeconds);
      }),
    pause: (_token) => run(async (kit) => kit.pause()),
    resume: (_token) => run((kit) => kit.play()),
    setVolume: (_token, volume) =>
      run(async (kit) => {
        kit.volume = volume;
      }),
  };
}

export function localStorageAppleMusicTokenStore(): AppleMusicTokenStore {
  const fallbacks = new Map<string, string>();
  return {
    load() {
      const at = riderKey(USER_KEY);
      try {
        return localStorage.getItem(at) ?? fallbacks.get(at) ?? null;
      } catch {
        return fallbacks.get(at) ?? null;
      }
    },
    save(token) {
      const at = riderKey(USER_KEY);
      fallbacks.set(at, token);
      try {
        localStorage.setItem(at, token);
      } catch {}
      announceConnection("appleMusicToken");
    },
    clear() {
      const at = riderKey(USER_KEY);
      fallbacks.delete(at);
      try {
        localStorage.removeItem(at);
      } catch {}
      announceConnection("appleMusicToken");
    },
  };
}

export function localStorageAppleMusicSourceStore(): MusicSourceStore {
  const fallbacks = new Map<string, Record<string, string>>();
  return {
    load() {
      const at = riderKey(SOURCES_KEY);
      const fallback = fallbacks.get(at) ?? {};
      try {
        const v: unknown = JSON.parse(localStorage.getItem(at) ?? "null");
        if (!isRecord(v)) return fallback;
        const map: Record<string, string> = {};
        for (const [key, value] of Object.entries(v))
          if (typeof value === "string") map[key] = value;
        return map;
      } catch {
        return fallback;
      }
    },
    save(map) {
      const at = riderKey(SOURCES_KEY);
      fallbacks.set(at, { ...map });
      try {
        localStorage.setItem(at, JSON.stringify(map));
      } catch {}
      announceConnection("appleMusicSources");
    },
  };
}
