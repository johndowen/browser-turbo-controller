import {
  SpotifyError,
  type SpotifyLink,
  type SpotifyTokenStore,
  type SpotifyTokens,
} from "@turbo/core";

/** Set at build time from the Spotify developer app. Empty until it is registered. */
export const SPOTIFY_CLIENT_ID: string =
  (import.meta as { env?: Record<string, string> }).env
    ?.VITE_SPOTIFY_CLIENT_ID ?? "";

const SCOPES =
  "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const KEY = "spotify-sign-in";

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
  };
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token ?? keepRefresh ?? "",
    expiresAt: now + j.expires_in * 1000,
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
