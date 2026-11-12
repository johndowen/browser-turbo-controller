/**
 * Adds the suggested tracks to the Rider's own Spotify as sixteen private
 * playlists (one per Genre and Energy Tier) and records each as that Genre and
 * tier's Music Source. Safe to repeat: playlists already made are reused and
 * only what is missing is created or filled.
 */

import type { EnergyTier } from "./soundtrack.js";
import {
  failureMessage,
  type SpotifyAccount,
  SpotifyError,
} from "./spotify.js";
import {
  ENERGY_TIERS,
  GENRE_LABELS,
  GENRES,
  type Genre,
  SUGGESTED_TRACKS,
  TIER_LABELS,
} from "./suggestedTracks.js";

/** The Spotify playlist behind each Genre and Energy Tier's Music Source, by key. */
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

/** The recognisable name of a suggested playlist in the Rider's Spotify. */
export function suggestedPlaylistName(genre: Genre, tier: EnergyTier): string {
  return `Turbo · ${GENRE_LABELS[genre]} · ${TIER_LABELS[tier]}`;
}

export type AddPlaylistsResult =
  | { readonly ok: true; readonly created: number }
  | {
      readonly ok: false;
      /** The Rider must sign in again to grant playlist permission. */
      readonly reconnect: boolean;
      readonly message: string;
    };

export const RECONNECT_MESSAGE =
  "Reconnect Spotify to let the app create private playlists.";

/** True while the offer applies: connected and no Music Source recorded yet. */
export function shouldOfferSuggestedPlaylists(
  account: SpotifyAccount,
  store: MusicSourceStore,
): boolean {
  return account.connected && Object.keys(store.load()).length === 0;
}

export async function addSuggestedPlaylists(
  account: SpotifyAccount,
  store: MusicSourceStore,
): Promise<AddPlaylistsResult> {
  if (!account.canCreatePlaylists)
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
        const name = suggestedPlaylistName(genre, tier);
        let id = existing.find((p) => p.name === name)?.id;
        let have: string[] = [];
        if (id) have = await link.playlistTrackIds(token, id);
        else {
          id = await link.createPlaylist(token, name);
          created++;
        }
        const missing = SUGGESTED_TRACKS[genre][tier]
          .map((t) => t.spotifyId)
          .filter((t) => !have.includes(t));
        if (missing.length > 0) await link.addTracks(token, id, missing);
        store.save({ ...store.load(), [key]: id });
      }
    }
    return { ok: true, created };
  } catch (e) {
    const rejected = e instanceof SpotifyError && e.kind === "rejected";
    return {
      ok: false,
      reconnect: rejected,
      message: failureMessage(e),
    };
  }
}
