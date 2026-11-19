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

export function parsePlaylistLink(text: string): string | null {
  const t = text.trim();
  const uri = /^spotify:playlist:([A-Za-z0-9]+)$/.exec(t);
  if (uri?.[1]) return uri[1];
  const url =
    /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9]+)(?:[/?#].*)?$/.exec(
      t,
    );
  return url?.[1] ?? null;
}

export interface MusicSourceView {
  readonly set: boolean;
  readonly replaced: boolean;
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

export async function unreadableMusicSources(
  account: SpotifyAccount,
  store: MusicSourceStore,
): Promise<ReadonlySet<string>> {
  const bad = new Set<string>();
  const map = store.load();
  const entries = Object.entries(map).filter(
    ([key]) => !key.startsWith("replaced/"),
  );
  if (entries.length === 0) return bad;
  try {
    const token = await account.accessToken();
    if (!token) return bad;
    const own = new Set(
      (await account.spotifyLink.ownPlaylists(token)).map((p) => p.id),
    );
    for (const [key, id] of entries) {
      if (!own.has(id)) {
        bad.add(key);
        continue;
      }
      const tracks = await account.spotifyLink.playlistTracks(token, id);
      if (!tracks.some((t) => t.durationSeconds > 0)) bad.add(key);
    }
  } catch {
    return new Set();
  }
  return bad;
}

export async function restoreMusicSource(
  account: SpotifyAccount,
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
): Promise<MusicSourceChange> {
  return resetMusicSource(account, store, genre, tier);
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
