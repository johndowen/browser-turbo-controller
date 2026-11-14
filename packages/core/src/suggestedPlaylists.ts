import type { EnergyTier } from "./soundtrack.js";
import {
  failureMessage,
  type SpotifyAccount,
  SpotifyError,
  type SpotifyLink,
  type SpotifyPlaylistRef,
} from "./spotify.js";
import {
  ENERGY_TIERS,
  GENRE_LABELS,
  GENRES,
  type Genre,
  SUGGESTED_TRACKS,
  TIER_LABELS,
} from "./suggestedTracks.js";

export type MusicSourceMap = Readonly<Record<string, string>>;

export const musicSourceKey = (genre: Genre, tier: EnergyTier) =>
  `${genre}/${tier}`;

export interface MusicSourceStore {
  load(): MusicSourceMap;
  save(map: MusicSourceMap): void;
}

export function memoryMusicSourceStore(
  initial: MusicSourceMap = {},
): MusicSourceStore {
  let map = initial;
  return {
    load: () => map,
    save(m) {
      map = m;
    },
  };
}

export const SUGGESTED_PLAYLIST_COUNT = GENRES.length * ENERGY_TIERS.length;

export function suggestedPlaylistName(genre: Genre, tier: EnergyTier): string {
  return `Turbo · ${GENRE_LABELS[genre]} · ${TIER_LABELS[tier]}`;
}

export type AddPlaylistsResult =
  | { readonly ok: true; readonly created: number }
  | {
      readonly ok: false;
      readonly reconnect: boolean;
      readonly message: string;
    };

export const RECONNECT_MESSAGE =
  "Reconnect Spotify to let the app create private playlists.";

export function shouldOfferSuggestedPlaylists(
  account: SpotifyAccount,
  store: MusicSourceStore,
): boolean {
  return account.connected && Object.keys(store.load()).length === 0;
}

export async function ensureSuggestedPlaylist(
  link: SpotifyLink,
  token: string,
  genre: Genre,
  tier: EnergyTier,
  existing: readonly SpotifyPlaylistRef[],
): Promise<{ id: string; created: boolean }> {
  const name = suggestedPlaylistName(genre, tier);
  let id = existing.find((p) => p.name === name)?.id;
  let have: string[] = [];
  let created = false;
  if (id) have = await link.playlistTrackIds(token, id);
  else {
    id = await link.createPlaylist(token, name);
    created = true;
  }
  const missing = SUGGESTED_TRACKS[genre][tier]
    .map((t) => t.spotifyId)
    .filter((t) => !have.includes(t));
  if (missing.length > 0) await link.addTracks(token, id, missing);
  return { id, created };
}

export async function addSuggestedPlaylists(
  account: SpotifyAccount,
  store: MusicSourceStore,
): Promise<AddPlaylistsResult> {
  if (!account.hasAllPermissions)
    return { ok: false, reconnect: true, message: RECONNECT_MESSAGE };
  const link = account.spotifyLink;
  let created = 0;
  try {
    let token = await account.accessToken();
    if (!token) throw new SpotifyError("rejected");
    const existing = await link.ownPlaylists(token);
    for (const genre of GENRES) {
      for (const tier of ENERGY_TIERS) {
        const key = musicSourceKey(genre, tier);
        if (store.load()[key]) continue;
        token = await account.accessToken();
        if (!token) throw new SpotifyError("rejected");
        const made = await ensureSuggestedPlaylist(
          link,
          token,
          genre,
          tier,
          existing,
        );
        if (made.created) created++;
        store.save({ ...store.load(), [key]: made.id });
      }
    }
    return { ok: true, created };
  } catch (e) {
    return {
      ok: false,
      reconnect:
        e instanceof SpotifyError &&
        (e.kind === "rejected" || e.kind === "forbidden"),
      message: failureMessage(e),
    };
  }
}
