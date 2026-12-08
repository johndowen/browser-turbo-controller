import {
  SpotifyError,
  type SpotifyFailureKind,
  type SpotifyPlayer,
} from "@turbo/core";

interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  activateElement(): Promise<void>;
  addListener(event: string, listener: (data: unknown) => void): void;
}
interface Sdk {
  Player: new (options: {
    name: string;
    getOAuthToken: (give: (token: string) => void) => void;
    volume: number;
  }) => SdkPlayer;
}

const isSdk = (v: unknown): v is Sdk =>
  typeof v === "object" &&
  v !== null &&
  "Player" in v &&
  typeof v.Player === "function";

const readyDeviceId = (data: unknown) =>
  typeof data === "object" &&
  data !== null &&
  "device_id" in data &&
  typeof data.device_id === "string"
    ? data.device_id
    : null;

const SDK_URL = "https://sdk.scdn.co/spotify-player.js";
const SDK_WAIT_MS = 10_000;
const READY_WAIT_MS = 10_000;

function loadSdk(): Promise<Sdk> {
  const present: unknown = Reflect.get(window, "Spotify");
  if (isSdk(present)) return Promise.resolve(present);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SpotifyError("unavailable")),
      SDK_WAIT_MS,
    );
    Reflect.set(window, "onSpotifyWebPlaybackSDKReady", () => {
      clearTimeout(timer);
      const loaded: unknown = Reflect.get(window, "Spotify");
      if (isSdk(loaded)) resolve(loaded);
      else reject(new SpotifyError("unavailable"));
    });
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => {
      clearTimeout(timer);
      reject(new SpotifyError("unavailable"));
    };
    document.head.append(script);
  });
}

function failureKind(event: string): SpotifyFailureKind {
  switch (event) {
    case "authentication_error":
      return "rejected";
    case "account_error":
      return "premium";
    case "initialization_error":
      return "player";
    default:
      return "unavailable";
  }
}

const audioListeners = new Set<() => void>();
let audioBlocked = false;
let activeElement: (() => Promise<void>) | null = null;

function setAudioBlocked(blocked: boolean) {
  if (audioBlocked === blocked) return;
  audioBlocked = blocked;
  for (const listener of audioListeners) listener();
}

function ensurePlayer(state: Shared, sdk: Sdk): SdkPlayer {
  if (state.player) return state.player;
  const player = new sdk.Player({
    name: "Turbo",
    getOAuthToken: (give) => give(state.token),
    volume: 1,
  });
  state.player = player;
  activeElement = () => player.activateElement();
  player.addListener("autoplay_failed", () => setAudioBlocked(true));
  return player;
}

export const spotifyAudio = {
  preload() {
    void loadSdk().catch(() => undefined);
  },
  blocked: () => audioBlocked,
  subscribe(listener: () => void) {
    audioListeners.add(listener);
    return () => {
      audioListeners.delete(listener);
    };
  },
  activate() {
    const sdk: unknown = Reflect.get(window, "Spotify");
    if (isSdk(sdk)) ensurePlayer(sharedState(), sdk);
    if (!activeElement) return Promise.resolve();
    return activeElement().then(
      () => setAudioBlocked(false),
      () => undefined,
    );
  },
};

interface Shared {
  token: string;
  player: SdkPlayer | null;
  ready: Promise<{ player: SdkPlayer; deviceId: string }> | null;
  api: SpotifyPlayer | null;
}

let shared: Shared | null = null;
let sharedFor: unknown = null;

function emptyShared(): Shared {
  return { token: "", player: null, ready: null, api: null };
}

function sharedState(): Shared {
  const sdk: unknown = Reflect.get(window, "Spotify");
  if (shared === null) {
    shared = emptyShared();
    sharedFor = sdk;
  } else if (sdk !== undefined && sdk !== sharedFor) {
    if (sharedFor !== undefined) shared = emptyShared();
    sharedFor = sdk;
  }
  return shared;
}

const BACKOFF_START_MS = 5_000;
const BACKOFF_MAX_MS = 60_000;
let blockedUntil = 0;
let backoffMs = BACKOFF_START_MS;

function noteRateLimit(res: Response) {
  const header = res.headers.get("Retry-After");
  const asked = header === null ? Number.NaN : Number(header);
  let waitMs: number;
  if (Number.isFinite(asked)) {
    waitMs = Math.max(0, asked * 1000);
  } else {
    waitMs = backoffMs;
    backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
  }
  blockedUntil = Math.max(blockedUntil, Date.now() + waitMs);
}

async function waitForSpotify() {
  for (;;) {
    const left = blockedUntil - Date.now();
    if (left <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, left));
  }
}

export function browserSpotifyPlayer(): SpotifyPlayer {
  const state = sharedState();
  state.api ??= createPlayer(state);
  return state.api;
}

function createPlayer(state: Shared): SpotifyPlayer {
  const start = (accessToken: string) => {
    state.token = accessToken;
    state.ready ??= (async () => {
      const sdk = await loadSdk();
      const player = ensurePlayer(state, sdk);
      void player.activateElement().catch(() => undefined);
      return new Promise<{ player: SdkPlayer; deviceId: string }>(
        (resolve, reject) => {
          const timer = setTimeout(
            () => reject(new SpotifyError("unavailable")),
            READY_WAIT_MS,
          );
          player.addListener("ready", (data) => {
            clearTimeout(timer);
            const deviceId = readyDeviceId(data);
            if (deviceId === null) reject(new SpotifyError("unavailable"));
            else resolve({ player, deviceId });
          });
          for (const event of [
            "initialization_error",
            "authentication_error",
            "account_error",
            "playback_error",
          ])
            player.addListener(event, () =>
              reject(new SpotifyError(failureKind(event))),
            );
          void player.connect().then((ok) => {
            if (!ok) reject(new SpotifyError("unavailable"));
          });
        },
      );
    })();
    const attempt = state.ready;
    attempt.catch(() => {
      if (state.ready === attempt) state.ready = null;
    });
    return attempt;
  };
  return {
    async play(accessToken, trackId, offsetSeconds) {
      const { deviceId } = await start(accessToken);
      const send = async () => {
        await waitForSpotify();
        try {
          return await fetch(
            `https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`,
            {
              method: "PUT",
              headers: { Authorization: `Bearer ${accessToken}` },
              body: JSON.stringify({
                uris: [`spotify:track:${trackId}`],
                position_ms: Math.round(offsetSeconds * 1000),
              }),
            },
          );
        } catch {
          throw new SpotifyError("unavailable");
        }
      };
      let res = await send();
      if (res.status === 429) {
        noteRateLimit(res);
        res = await send();
        if (res.status === 429) noteRateLimit(res);
      }
      if (res.ok) backoffMs = BACKOFF_START_MS;
      if (res.status === 401 || res.status === 403)
        throw new SpotifyError("rejected");
      if (!res.ok) throw new SpotifyError("unavailable");
    },
    async pause(accessToken) {
      await (await start(accessToken)).player.pause();
    },
    async resume(accessToken) {
      await (await start(accessToken)).player.resume();
    },
    async setVolume(accessToken, volume) {
      await (await start(accessToken)).player.setVolume(volume);
    },
  };
}
