import {
  GENRES,
  type Genre,
  type MusicSourceStore,
  REQUIRED_SCOPES,
  SpotifyError,
  type SpotifyLink,
  type SpotifyTokenStore,
  type SpotifyTokens,
} from "@turbo/core";
import { announceConnection } from "./connectionEvents.js";
import { ITEM_FIELDS, parsePlaylistItem } from "./playlistItems";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const asString = (v: unknown) => (typeof v === "string" ? v : undefined);
const asNumber = (v: unknown) => (typeof v === "number" ? v : undefined);

const configuredClientId: unknown = import.meta.env?.VITE_SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_ID: string = asString(configuredClientId) ?? "";

const SCOPES = REQUIRED_SCOPES.join(" ");
const TOKEN_URL = "https://accounts.spotify.com/api/token";
export const KEY = "spotify-sign-in";
export const SOURCES_KEY = "spotify-music-sources";

export function localStorageMusicSourceStore(): MusicSourceStore {
  return {
    load() {
      try {
        const v: unknown = JSON.parse(
          localStorage.getItem(SOURCES_KEY) ?? "{}",
        );
        if (!isRecord(v)) return {};
        const map: Record<string, string> = {};
        for (const [key, value] of Object.entries(v))
          if (typeof value === "string") map[key] = value;
        return map;
      } catch {
        return {};
      }
    },
    save(map) {
      try {
        localStorage.setItem(SOURCES_KEY, JSON.stringify(map));
      } catch {}
      announceConnection("spotifySources");
    },
  };
}

const API = "https://api.spotify.com/v1";

async function api(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });
  } catch {
    throw new SpotifyError("unavailable");
  }
  if (res.status === 401) throw new SpotifyError("rejected");
  if (res.status === 403) throw new SpotifyError("forbidden");
  if (!res.ok) throw new SpotifyError("unavailable");
  return res.json().catch(() => ({}));
}

async function allPages<T>(
  token: string,
  first: string,
  parse: (item: unknown) => T | null,
): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = first;
  while (next) {
    const page = await api(token, next);
    if (!isRecord(page)) break;
    if (Array.isArray(page.items))
      for (const raw of page.items) {
        const item = parse(raw);
        if (item !== null) items.push(item);
      }
    next = asString(page.next) ?? null;
  }
  return items;
}

export function isSpotifyTokens(v: unknown): v is SpotifyTokens {
  return (
    isRecord(v) &&
    typeof v.accessToken === "string" &&
    typeof v.refreshToken === "string" &&
    typeof v.expiresAt === "number" &&
    (v.scope === undefined || typeof v.scope === "string")
  );
}

export function localStorageTokenStore(): SpotifyTokenStore {
  return {
    load() {
      try {
        const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
        return isSpotifyTokens(v) ? v : null;
      } catch {
        return null;
      }
    },
    save(tokens) {
      try {
        localStorage.setItem(KEY, JSON.stringify(tokens));
      } catch {}
      announceConnection("spotifyTokens");
    },
    clear() {
      try {
        localStorage.removeItem(KEY);
      } catch {}
      announceConnection("spotifyTokens");
    },
  };
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function tokenRequest(
  body: URLSearchParams,
  keepRefresh?: string,
  keepScope?: string,
  now = Date.now(),
): Promise<SpotifyTokens> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, { method: "POST", body });
  } catch {
    throw new SpotifyError("unavailable");
  }
  if (res.status >= 500) throw new SpotifyError("unavailable");
  if (!res.ok) throw new SpotifyError("rejected");
  const j: unknown = await res.json().catch(() => null);
  const accessToken = isRecord(j) ? asString(j.access_token) : undefined;
  const expiresIn = isRecord(j) ? asNumber(j.expires_in) : undefined;
  if (!isRecord(j) || accessToken === undefined || expiresIn === undefined)
    throw new SpotifyError("rejected");
  const scope = asString(j.scope) ?? keepScope;
  return {
    accessToken,
    refreshToken: asString(j.refresh_token) ?? keepRefresh ?? "",
    expiresAt: now + expiresIn * 1000,
    ...(scope ? { scope } : {}),
  };
}

export function browserSpotifyLink(
  clientId = SPOTIFY_CLIENT_ID,
  redirectUriOverride?: string,
): SpotifyLink {
  const redirectUri = () =>
    redirectUriOverride ?? `${location.origin}/spotify-callback.html`;
  return {
    async signIn(options) {
      if (!clientId) throw new SpotifyError("not-configured");
      const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = b64url(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(verifier),
          ),
        ),
      );
      const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
      const url = new URL("https://accounts.spotify.com/authorize");
      url.search = new URLSearchParams({
        client_id: clientId,
        response_type: "code",
        redirect_uri: redirectUri(),
        code_challenge_method: "S256",
        code_challenge: challenge,
        scope: SCOPES,
        state,
        ...(options?.forceConsent ? { show_dialog: "true" } : {}),
      }).toString();
      const popup = window.open(
        url.toString(),
        `spotify-sign-in-${state}`,
        "width=480,height=700",
      );
      if (!popup) throw new SpotifyError("blocked");
      const code = await new Promise<string>((resolve, reject) => {
        const timer = setInterval(() => {
          if (popup.closed) done(() => reject(new SpotifyError("denied")));
        }, 500);
        const onMessage = (e: MessageEvent) => {
          if (e.origin !== location.origin) return;
          const d: unknown = e.data;
          if (!isRecord(d) || !isRecord(d.spotify)) return;
          if (d.spotify.state !== state) return;
          const received = asString(d.spotify.code);
          const error = asString(d.spotify.error) ?? "";
          const missing = /insufficient|scope/i.test(error);
          done(() =>
            received
              ? resolve(received)
              : reject(new SpotifyError(missing ? "forbidden" : "denied")),
          );
        };
        const done = (finish: () => void) => {
          clearInterval(timer);
          window.removeEventListener("message", onMessage);
          popup.close();
          finish();
        };
        window.addEventListener("message", onMessage);
      });
      return tokenRequest(
        new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri(),
          client_id: clientId,
          code_verifier: verifier,
        }),
      );
    },
    refresh: (refreshToken) =>
      tokenRequest(
        new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
          client_id: clientId,
        }),
        refreshToken,
      ),
    async ownPlaylists(token) {
      return allPages(token, "/me/playlists?limit=50", (p) => {
        if (!isRecord(p)) return null;
        const id = asString(p.id);
        const name = asString(p.name);
        return id === undefined || name === undefined ? null : { id, name };
      });
    },
    async playlistTrackIds(token, playlistId) {
      return allPages(
        token,
        `/playlists/${playlistId}/items?limit=100&fields=${ITEM_FIELDS}`,
        (i) => parsePlaylistItem(i)?.id ?? null,
      );
    },
    async playlistTracks(token, playlistId) {
      return allPages(
        token,
        `/playlists/${playlistId}/items?limit=100&fields=${ITEM_FIELDS}`,
        (i) => {
          const parsed = parsePlaylistItem(i);
          return parsed?.durationMs
            ? {
                id: parsed.id,
                durationSeconds: parsed.durationMs / 1000,
                ...(parsed.title ? { title: parsed.title } : {}),
                ...(parsed.artist ? { artist: parsed.artist } : {}),
              }
            : null;
        },
      );
    },
    async createPlaylist(token, name) {
      const j = await api(token, "/me/playlists", {
        method: "POST",
        body: JSON.stringify({
          name,
          public: false,
          description: "Suggested tracks for Turbo Rides. Yours to change.",
        }),
      });
      const id = isRecord(j) ? asString(j.id) : undefined;
      if (!id) throw new SpotifyError("unavailable");
      if (!isRecord(j) || j.public !== false)
        await api(token, `/playlists/${id}`, {
          method: "PUT",
          body: JSON.stringify({ public: false }),
        });
      return id;
    },
    async unfollowPlaylist(token, playlistId) {
      await api(token, `/playlists/${playlistId}/followers`, {
        method: "DELETE",
      });
    },
    async addTracks(token, playlistId, trackIds) {
      for (let i = 0; i < trackIds.length; i += 100)
        await api(token, `/playlists/${playlistId}/items`, {
          method: "POST",
          body: JSON.stringify({
            uris: trackIds.slice(i, i + 100).map((t) => `spotify:track:${t}`),
          }),
        });
    },
    async product(accessToken) {
      let res: Response;
      try {
        res = await fetch("https://api.spotify.com/v1/me", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } catch {
        throw new SpotifyError("unavailable");
      }
      if (res.status >= 500) throw new SpotifyError("unavailable");
      if (res.status === 403)
        throw new SpotifyError("forbidden", "forbidden", res.status);
      if (!res.ok) throw new SpotifyError("rejected", "rejected", res.status);
      const body: unknown = await res.json().catch(() => null);
      return isRecord(body) ? asString(body.product) : undefined;
    },
  };
}

const GENRE_KEY = "music-genre";

export function loadGenre(): Genre | "off" {
  try {
    const v = JSON.parse(localStorage.getItem(GENRE_KEY) ?? "null");
    return GENRES.find((g) => g === v) ?? "off";
  } catch {
    return "off";
  }
}

export function storedGenre(): Genre | "off" | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(GENRE_KEY) ?? "null");
    return GENRES.find((g) => g === v) ?? (v === "off" ? "off" : undefined);
  } catch {
    return undefined;
  }
}

let genreListener: (genre: Genre | "off") => void = () => {};
export function onGenreSaved(listener: (genre: Genre | "off") => void): void {
  genreListener = listener;
}

export function saveGenre(genre: Genre | "off", quiet = false): void {
  try {
    localStorage.setItem(GENRE_KEY, JSON.stringify(genre));
  } catch {}
  if (!quiet) genreListener(genre);
}
