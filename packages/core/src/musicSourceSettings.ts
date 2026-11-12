/**
 * Replacing and resetting a Music Source from Settings. The Rider pastes a link
 * to a playlist they own; it is checked, read, and then recorded as that Genre
 * and tier's Music Source. Reset goes back to the suggested playlist.
 */

import type { EnergyTier } from "./soundtrack.js";
import { failureMessage, type SpotifyAccount } from "./spotify.js";
import {
  ensureSuggestedPlaylist,
  type MusicSourceStore,
  musicSourceKey,
} from "./suggestedPlaylists.js";
import type { Genre } from "./suggestedTracks.js";

export type MusicSourceChange =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export const INVALID_LINK_MESSAGE =
  "That is not a Spotify playlist link. Copy the link from the playlist's Share menu.";
export const NOT_OWNED_MESSAGE =
  "That playlist is not yours. Only playlists you own can be used.";
export const EMPTY_PLAYLIST_MESSAGE =
  "That playlist has no songs to play. Add some, or pick another.";
const SIGNED_OUT_MESSAGE = "Connect Spotify first.";

const replacedKey = (genre: Genre, tier: EnergyTier) =>
  `replaced/${musicSourceKey(genre, tier)}`;

/** The playlist ID in a Spotify playlist link or URI, or null if it is not one. */
export function parsePlaylistLink(text: string): string | null {
  const t = text.trim();
  const uri = /^spotify:playlist:([A-Za-z0-9]+)$/.exec(t);
  if (uri) return uri[1] as string;
  const url =
    /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]+)(?:[/?#].*)?$/.exec(
      t,
    );
  return url ? (url[1] as string) : null;
}

export interface MusicSourceView {
  /** True when a Music Source is recorded for this Genre and tier. */
  readonly set: boolean;
  /** True when the Rider replaced the suggested playlist. */
  readonly replaced: boolean;
  /** The name of the Rider's own playlist, when replaced. */
  readonly name: string | null;
}

export function describeMusicSource(
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
): MusicSourceView {
  const map = store.load();
  const mark = map[replacedKey(genre, tier)];
  return {
    set: Boolean(map[musicSourceKey(genre, tier)]),
    replaced: mark !== undefined,
    name: mark || null,
  };
}

export async function replaceMusicSource(
  account: SpotifyAccount,
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
  linkText: string,
): Promise<MusicSourceChange> {
  const id = parsePlaylistLink(linkText);
  if (!id) return { ok: false, message: INVALID_LINK_MESSAGE };
  try {
    const token = await account.accessToken();
    if (!token) return { ok: false, message: SIGNED_OUT_MESSAGE };
    const own = (await account.spotifyLink.ownPlaylists(token)).find(
      (p) => p.id === id,
    );
    if (!own) return { ok: false, message: NOT_OWNED_MESSAGE };
    const tracks = await account.spotifyLink.playlistTracks(token, id);
    if (tracks.length === 0)
      return { ok: false, message: EMPTY_PLAYLIST_MESSAGE };
    store.save({
      ...store.load(),
      [musicSourceKey(genre, tier)]: id,
      [replacedKey(genre, tier)]: own.name,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: failureMessage(e) };
  }
}

export async function resetMusicSource(
  account: SpotifyAccount,
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
): Promise<MusicSourceChange> {
  try {
    const token = await account.accessToken();
    if (!token) return { ok: false, message: SIGNED_OUT_MESSAGE };
    const existing = await account.spotifyLink.ownPlaylists(token);
    const { id } = await ensureSuggestedPlaylist(
      account.spotifyLink,
      token,
      genre,
      tier,
      existing,
    );
    const { [replacedKey(genre, tier)]: _dropped, ...rest } = store.load();
    store.save({ ...rest, [musicSourceKey(genre, tier)]: id });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: failureMessage(e) };
  }
}
