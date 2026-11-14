import type { MusicProvider } from "./music.js";
import type { EnergyTier, MusicSources, Track } from "./soundtrack.js";
import {
  failureMessage,
  PREMIUM_MESSAGE,
  type SpotifyAccount,
  SpotifyError,
} from "./spotify.js";
import { type MusicSourceStore, musicSourceKey } from "./suggestedPlaylists.js";
import type { Genre } from "./suggestedTracks.js";

export interface SpotifyPlayer {
  play(
    accessToken: string,
    trackId: string,
    offsetSeconds: number,
  ): Promise<void>;
  pause(accessToken: string): Promise<void>;
  resume(accessToken: string): Promise<void>;
  setVolume(accessToken: string, volume: number): Promise<void>;
}

export const FADE_MS = 600;
const FADE_STEPS = 6;

export class SpotifyMusicProvider implements MusicProvider {
  readonly connected = true;
  private chain: Promise<void> = Promise.resolve();
  private volume = 1;
  private muted = false;
  private readonly listeners = new Set<(message: string) => void>();

  constructor(
    private readonly account: SpotifyAccount,
    private readonly player: SpotifyPlayer,
    private readonly wait: (ms: number) => Promise<void>,
  ) {}

  play(trackId: string, offsetSeconds: number): void {
    this.queue(async (token) => {
      await this.player.setVolume(token, this.effectiveVolume());
      await this.player.play(token, trackId, offsetSeconds);
    });
  }

  fadeOut(): void {
    this.queue(async (token) => {
      const from = this.effectiveVolume();
      for (let i = FADE_STEPS - 1; i >= 0; i--) {
        await this.player.setVolume(token, (from * i) / FADE_STEPS);
        await this.wait(FADE_MS / FADE_STEPS);
      }
      await this.player.pause(token);
    });
  }

  pause(): void {
    this.queue((token) => this.player.pause(token));
  }

  resume(): void {
    this.queue((token) => this.player.resume(token));
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    const level = this.effectiveVolume();
    this.queue((token) => this.player.setVolume(token, level));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const level = this.effectiveVolume();
    this.queue((token) => this.player.setVolume(token, level));
  }

  onFailure(listener: (message: string) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private effectiveVolume(): number {
    return this.muted ? 0 : this.volume;
  }

  private queue(command: (token: string) => Promise<void>): void {
    this.chain = this.chain.then(async () => {
      try {
        const token = await this.account.accessToken();
        if (!token) throw new SpotifyError("rejected");
        await command(token);
      } catch (e) {
        const message = failureMessage(e);
        for (const l of this.listeners) l(message);
      }
    });
  }
}

export type PlayerCall =
  | { readonly type: "play"; readonly trackId: string; readonly offset: number }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "setVolume"; readonly volume: number };

export interface FakeSpotifyPlayer extends SpotifyPlayer {
  readonly calls: PlayerCall[];
  broken: SpotifyError | null;
  startedWithoutToken: boolean;
}

export function fakeSpotifyPlayer(): FakeSpotifyPlayer {
  const calls: PlayerCall[] = [];
  const check = (token: string) => {
    if (token) return;
    player.startedWithoutToken = true;
    throw new SpotifyError("rejected");
  };
  const player: FakeSpotifyPlayer = {
    calls,
    broken: null,
    startedWithoutToken: false,
    async play(token, trackId, offset) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "play", trackId, offset });
    },
    async pause(token) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "pause" });
    },
    async resume(token) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "resume" });
    },
    async setVolume(token, volume) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "setVolume", volume });
    },
  };
  return player;
}

export type MusicSetup =
  | {
      readonly kind: "ready";
      readonly provider: MusicProvider;
      readonly sources: MusicSources;
    }
  | { readonly kind: "offline" }
  | {
      readonly kind: "problem";
      readonly message: string;
      readonly reconnect: boolean;
    };

export const NO_SOURCE_MESSAGE =
  "A Music Source for this Genre could not be read. Choose Off, or check your playlists in Settings.";

export async function prepareMusic(options: {
  readonly account: SpotifyAccount;
  readonly sources: MusicSourceStore;
  readonly genre: Genre;
  readonly player: SpotifyPlayer;
  readonly wait: (ms: number) => Promise<void>;
  readonly online: boolean;
}): Promise<MusicSetup> {
  const { account, genre } = options;
  if (!options.online) return { kind: "offline" };
  if (account.status === "needs-premium")
    return { kind: "problem", message: PREMIUM_MESSAGE, reconnect: false };
  if (account.connected && !account.hasAllPermissions)
    return {
      kind: "problem",
      message: failureMessage(new SpotifyError("forbidden")),
      reconnect: true,
    };
  const token = await account.accessToken();
  if (!token) {
    const lost = account.status !== "connected";
    return {
      kind: "problem",
      message: failureMessage(
        new SpotifyError(lost ? "rejected" : "unavailable"),
      ),
      reconnect: lost,
    };
  }
  const map = options.sources.load();
  const tracksFor = async (tier: EnergyTier): Promise<readonly Track[]> => {
    const playlist = map[musicSourceKey(genre, tier)];
    if (!playlist) return [];
    const tracks = await account.spotifyLink.playlistTracks(token, playlist);
    return tracks.filter((t) => t.durationSeconds > 0);
  };
  const noSource = {
    kind: "problem",
    message: NO_SOURCE_MESSAGE,
    reconnect: false,
  } as const;
  let tiers: MusicSources;
  try {
    const easy = await tracksFor("easy");
    if (easy.length === 0) return noSource;
    const steady = await tracksFor("steady");
    if (steady.length === 0) return noSource;
    const hard = await tracksFor("hard");
    if (hard.length === 0) return noSource;
    const allOut = await tracksFor("all-out");
    if (allOut.length === 0) return noSource;
    tiers = { easy, steady, hard, "all-out": allOut };
  } catch (e) {
    const rejected = e instanceof SpotifyError && e.kind === "rejected";
    const forbidden = e instanceof SpotifyError && e.kind === "forbidden";
    return {
      kind: "problem",
      message: rejected ? NO_SOURCE_MESSAGE : failureMessage(e),
      reconnect: forbidden,
    };
  }
  return {
    kind: "ready",
    provider: new SpotifyMusicProvider(account, options.player, options.wait),
    sources: tiers,
  };
}
