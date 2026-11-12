import { SpotifyError, type SpotifyPlayer } from "@turbo/core";

/** The parts of the Spotify Web Playback SDK this app uses. */
interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  setVolume(volume: number): Promise<void>;
  activateElement(): Promise<void>;
  addListener(event: string, listener: (data: never) => void): void;
}
interface Sdk {
  Player: new (options: {
    name: string;
    getOAuthToken: (give: (token: string) => void) => void;
    volume: number;
  }) => SdkPlayer;
}
type SdkWindow = {
  Spotify?: Sdk;
  onSpotifyWebPlaybackSDKReady?: () => void;
};

const SDK_URL = "https://sdk.scdn.co/spotify-player.js";
const SDK_WAIT_MS = 10_000;

function loadSdk(): Promise<Sdk> {
  const w = window as unknown as SdkWindow;
  if (w.Spotify) return Promise.resolve(w.Spotify);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SpotifyError("unavailable")),
      SDK_WAIT_MS,
    );
    w.onSpotifyWebPlaybackSDKReady = () => {
      clearTimeout(timer);
      if (w.Spotify) resolve(w.Spotify);
      else reject(new SpotifyError("unavailable"));
    };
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

/** Plays in this browser tab with the Spotify Web Playback SDK (ADR 0009). Created when the Rider starts the Ride, so the click lets the tab play. */
export function browserSpotifyPlayer(): SpotifyPlayer {
  let token = "";
  let ready: Promise<{ player: SdkPlayer; deviceId: string }> | null = null;
  const start = () => {
    ready ??= (async () => {
      const sdk = await loadSdk();
      const player = new sdk.Player({
        name: "Turbo",
        getOAuthToken: (give) => give(token),
        volume: 1,
      });
      void player.activateElement();
      return new Promise<{ player: SdkPlayer; deviceId: string }>(
        (resolve, reject) => {
          player.addListener("ready", ((d: { device_id: string }) =>
            resolve({ player, deviceId: d.device_id })) as never);
          for (const event of [
            "initialization_error",
            "authentication_error",
            "account_error",
            "playback_error",
          ])
            player.addListener(event, (() =>
              reject(
                new SpotifyError(
                  event === "authentication_error" ? "rejected" : "unavailable",
                ),
              )) as never);
          void player.connect().then((ok) => {
            if (!ok) reject(new SpotifyError("unavailable"));
          });
        },
      );
    })();
    return ready;
  };
  return {
    async play(accessToken, trackId, offsetSeconds) {
      token = accessToken;
      const { deviceId } = await start();
      let res: Response;
      try {
        res = await fetch(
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
      if (res.status === 401 || res.status === 403)
        throw new SpotifyError("rejected");
      if (!res.ok) throw new SpotifyError("unavailable");
    },
    async pause() {
      await (await start()).player.pause();
    },
    async resume() {
      await (await start()).player.resume();
    },
    async setVolume(volume) {
      await (await start()).player.setVolume(volume);
    },
  };
}
