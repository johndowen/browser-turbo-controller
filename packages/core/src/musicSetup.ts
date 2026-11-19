import type { MusicProvider } from "./music.js";
import {
  type FakeTokenPlayer,
  fakeTokenPlayer,
  PlayerMusicProvider,
  type TokenPlayer,
} from "./playerMusicProvider.js";
import type { EnergyTier, MusicSources, Track } from "./soundtrack.js";
import {
  failureMessage,
  PREMIUM_MESSAGE,
  type SpotifyAccount,
  SpotifyError,
} from "./spotify.js";
import {
  genreIsMissingPlaylists,
  MISSING_PLAYLISTS_MESSAGE,
  type MusicSourceStore,
  musicSourceKey,
} from "./suggestedPlaylists.js";
import type { Genre } from "./suggestedTracks.js";

export type SpotifyPlayer = TokenPlayer;

export class SpotifyMusicProvider extends PlayerMusicProvider {
  constructor(
    account: SpotifyAccount,
    player: SpotifyPlayer,
    wait: (ms: number) => Promise<void>,
  ) {
    super({
      token: () => account.accessToken(),
      player,
      wait,
      signedOut: () => new SpotifyError("rejected"),
      describe: failureMessage,
    });
  }
}

export type FakeSpotifyPlayer = FakeTokenPlayer;

export const fakeSpotifyPlayer = (): FakeSpotifyPlayer =>
  fakeTokenPlayer(() => new SpotifyError("rejected"));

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
      readonly missingPlaylists?: boolean;
    };

export const NO_SOURCE_MESSAGE =
  "A Music Source for this Genre could not be read. Choose Off, or open Settings, then Music, and use Restore on the playlist that needs repair.";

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
  if (genreIsMissingPlaylists(options.sources, genre))
    return {
      kind: "problem",
      message: MISSING_PLAYLISTS_MESSAGE,
      reconnect: false,
      missingPlaylists: true,
    };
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
