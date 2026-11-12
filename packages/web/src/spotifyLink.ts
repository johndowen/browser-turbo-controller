import {
  GENRES,
  type Genre,
  type MusicSourceMap,
  type MusicSourceStore,
  PLAYLIST_SCOPE,
  SpotifyError,
  type SpotifyLink,
  type SpotifyTokenStore,
  type SpotifyTokens,
} from "@turbo/core";

/** Set at build time from the Spotify developer app. Empty until it is registered. */
export const SPOTIFY_CLIENT_ID: string =
  (import.meta as { env?: Record<string, string> }).env
    ?.VITE_SPOTIFY_CLIENT_ID ?? "";

const SCOPES = `streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state ${PLAYLIST_SCOPE}`;
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const KEY = "spotify-sign-in";
const SOURCES_KEY = "spotify-music-sources";

/** The playlists chosen as Music Sources: their own key, outside the Library, backups and exports. */
export function localStorageMusicSourceStore(): MusicSourceStore {
  return {
    load() {
      try {
        const v = JSON.parse(
          localStorage.getItem(SOURCES_KEY) ?? "{}",
        ) as MusicSourceMap;
        return v && typeof v === "object" ? v : {};
      } catch {
        return {};
      }
    },
    save(map) {
      try {
        localStorage.setItem(SOURCES_KEY, JSON.stringify(map));
      } catch {
        /* storage unavailable: lasts until reload */
      }
    },
  };
}

const API = "https://api.spotify.com/v1";

async function api<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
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
  if (res.status === 401 || res.status === 403)
    throw new SpotifyError("rejected");
  if (!res.ok) throw new SpotifyError("unavailable");
  return (await res.json().catch(() => ({}))) as T;
}

async function allPages<T>(token: string, first: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = first;
  while (next) {
    const page: { items: T[]; next: string | null } = await api(token, next);
    items.push(...page.items);
    next = page.next;
  }
  return items;
}

/** The Spotify sign-in lives in its own local-storage key: never in the Library, a backup, Ride File or export. */
export function localStorageTokenStore(): SpotifyTokenStore {
  return {
    load() {
      try {
        const v = JSON.parse(
          localStorage.getItem(KEY) ?? "null",
        ) as SpotifyTokens | null;
        return v && typeof v.accessToken === "string" ? v : null;
      } catch {
        return null;
      }
    },
    save(tokens) {
      try {
        localStorage.setItem(KEY, JSON.stringify(tokens));
      } catch {
        /* storage unavailable: sign-in lasts until reload */
      }
    },
    clear() {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* nothing to clear */
      }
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
  const j = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };
  const scope = j.scope ?? keepScope;
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? keepRefresh ?? "",
    expiresAt: now + j.expires_in * 1000,
    ...(scope ? { scope } : {}),
  };
}

/** PKCE in a popup: no client secret, no server. */
export function browserSpotifyLink(
  clientId = SPOTIFY_CLIENT_ID,
  redirectUriOverride?: string,
): SpotifyLink {
  const redirectUri = () =>
    redirectUriOverride ?? `${location.origin}/spotify-callback.html`;
  return {
    async signIn() {
      if (!clientId) throw new SpotifyError("unavailable");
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
      }).toString();
      const popup = window.open(
        url.toString(),
        "spotify-sign-in",
        "width=480,height=700",
      );
      if (!popup) throw new SpotifyError("unavailable");
      const code = await new Promise<string>((resolve, reject) => {
        const timer = setInterval(() => {
          if (popup.closed) done(() => reject(new SpotifyError("denied")));
        }, 500);
        const onMessage = (e: MessageEvent) => {
          if (e.origin !== location.origin) return;
          const d = e.data as { spotify?: { code?: string; state?: string } };
          if (!d?.spotify || d.spotify.state !== state) return;
          done(() =>
            d.spotify?.code
              ? resolve(d.spotify.code)
              : reject(new SpotifyError("denied")),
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
      const items = await allPages<{ id: string; name: string } | null>(
        token,
        "/me/playlists?limit=50",
      );
      return items.flatMap((p) => (p ? [{ id: p.id, name: p.name }] : []));
    },
    async playlistTrackIds(token, playlistId) {
      const items = await allPages<{ track?: { id?: string } | null } | null>(
        token,
        `/playlists/${playlistId}/items?limit=100&fields=items(track(id)),next`,
      );
      return items.flatMap((i) => (i?.track?.id ? [i.track.id] : []));
    },
    async playlistTracks(token, playlistId) {
      const items = await allPages<{
        track?: { id?: string; duration_ms?: number } | null;
      } | null>(
        token,
        `/playlists/${playlistId}/items?limit=100&fields=items(track(id,duration_ms)),next`,
      );
      return items.flatMap((i) =>
        i?.track?.id && i.track.duration_ms
          ? [{ id: i.track.id, durationSeconds: i.track.duration_ms / 1000 }]
          : [],
      );
    },
    async createPlaylist(token, name) {
      const j = await api<{ id: string }>(token, "/me/playlists", {
        method: "POST",
        body: JSON.stringify({
          name,
          public: false,
          description: "Suggested tracks for Turbo Rides. Yours to change.",
        }),
      });
      return j.id;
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
      if (!res.ok)
        throw new SpotifyError(res.status >= 500 ? "unavailable" : "rejected");
      return ((await res.json()) as { product?: string }).product ?? "free";
    },
  };
}

const GENRE_KEY = "music-genre";

/** The Rider's last Genre (or "off"), remembered in this browser. Off until they choose. */
export function loadGenre(): Genre | "off" {
  try {
    const v = JSON.parse(localStorage.getItem(GENRE_KEY) ?? "null");
    return v === "off" || GENRES.includes(v as Genre) ? (v as Genre) : "off";
  } catch {
    return "off";
  }
}

export function saveGenre(genre: Genre | "off"): void {
  try {
    localStorage.setItem(GENRE_KEY, JSON.stringify(genre));
  } catch {
    /* storage unavailable: lasts until reload */
  }
}
