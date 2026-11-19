import type { MusicSetup } from "./musicSetup.js";
import type {
  MusicSourceChange,
  MusicSourceView,
} from "./musicSourceSettings.js";
import {
  PlayerMusicProvider,
  type TokenPlayer,
} from "./playerMusicProvider.js";
import type { EnergyTier, MusicSources, Track } from "./soundtrack.js";
import { type MusicSourceStore, musicSourceKey } from "./suggestedPlaylists.js";
import { type Genre, SUGGESTED_TRACKS } from "./suggestedTracks.js";

export type AppleMusicFailureKind =
  | "denied"
  | "rejected"
  | "no-subscription"
  | "not-configured"
  | "unavailable";

export class AppleMusicError extends Error {
  constructor(
    readonly kind: AppleMusicFailureKind,
    message: string = kind,
  ) {
    super(message);
  }
}

export const SUBSCRIPTION_MESSAGE = "Music needs an Apple Music subscription.";

export function appleMusicFailureMessage(e: unknown): string {
  if (e instanceof AppleMusicError) {
    switch (e.kind) {
      case "denied":
        return "Apple Music sign-in was cancelled.";
      case "rejected":
        return "Apple Music sign-in expired. Connect Apple Music again.";
      case "no-subscription":
        return SUBSCRIPTION_MESSAGE;
      case "not-configured":
        return "Apple Music is not set up in this copy of the app.";
      case "unavailable":
        return "Apple Music could not be reached.";
    }
  }
  return "Apple Music could not be reached.";
}

export interface AppleMusicPlaylistRef {
  readonly kind: "catalog" | "library";
  readonly id: string;
}

export interface AppleMusicPlaylist {
  readonly name: string;
  readonly tracks: readonly Track[];
}

export interface AppleMusicLink {
  authorize(): Promise<string>;
  unauthorize(): Promise<void>;
  catalogSongs(ids: readonly string[]): Promise<Track[]>;
  playlist(
    userToken: string,
    ref: AppleMusicPlaylistRef,
  ): Promise<AppleMusicPlaylist>;
}

export interface AppleMusicTokenStore {
  load(): string | null;
  save(userToken: string): void;
  clear(): void;
}

export function memoryAppleMusicTokenStore(
  initial: string | null = null,
): AppleMusicTokenStore {
  let token = initial;
  return {
    load: () => token,
    save(t) {
      token = t;
    },
    clear() {
      token = null;
    },
  };
}

export type AppleMusicConnectResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export class AppleMusicAccount {
  constructor(
    private readonly link: AppleMusicLink,
    private readonly store: AppleMusicTokenStore,
  ) {}

  get appleMusicLink(): AppleMusicLink {
    return this.link;
  }

  get connected(): boolean {
    return this.store.load() !== null;
  }

  get status(): "connected" | "not-connected" {
    return this.connected ? "connected" : "not-connected";
  }

  userToken(): string | null {
    return this.store.load();
  }

  async connect(): Promise<AppleMusicConnectResult> {
    try {
      const token = await this.link.authorize();
      this.store.save(token);
      return { ok: true };
    } catch (e) {
      this.store.clear();
      return { ok: false, message: appleMusicFailureMessage(e) };
    }
  }

  disconnect(): void {
    this.store.clear();
    void this.link.unauthorize().catch(() => {});
  }

  signedOut(): void {
    this.store.clear();
  }
}

const isRejected = (e: unknown) =>
  e instanceof AppleMusicError && e.kind === "rejected";

export class AppleMusicProvider extends PlayerMusicProvider {
  constructor(
    account: AppleMusicAccount,
    player: TokenPlayer,
    wait: (ms: number) => Promise<void>,
  ) {
    super({
      token: async () => account.userToken(),
      player,
      wait,
      signedOut: () => new AppleMusicError("rejected"),
      describe: (e) => {
        if (isRejected(e)) account.signedOut();
        return appleMusicFailureMessage(e);
      },
    });
  }
}

export function parseAppleMusicPlaylistLink(
  text: string,
): AppleMusicPlaylistRef | null {
  const t = text.trim();
  const match =
    /^https?:\/\/music\.apple\.com\/(?:([a-z]{2})\/)?(library\/)?playlist\/(?:[^/?#]+\/)?((?:pl|p)\.[A-Za-z0-9-]+)(?:[?#].*)?$/.exec(
      t,
    );
  const id = match?.[3];
  if (!match || !id) return null;
  const library = match[2] !== undefined || !id.startsWith("pl.");
  return { kind: library ? "library" : "catalog", id };
}

const encodeRef = (ref: AppleMusicPlaylistRef) => `${ref.kind}:${ref.id}`;

function decodeRef(value: string): AppleMusicPlaylistRef | null {
  const at = value.indexOf(":");
  const kind = value.slice(0, at);
  const id = value.slice(at + 1);
  if (at < 1 || !id) return null;
  if (kind === "catalog" || kind === "library") return { kind, id };
  return null;
}

export function suggestedAppleMusicIds(
  genre: Genre,
  tier: EnergyTier,
): string[] {
  return SUGGESTED_TRACKS[genre][tier].flatMap((t) =>
    t.appleMusicId ? [t.appleMusicId] : [],
  );
}

const replacedKey = (genre: Genre, tier: EnergyTier) =>
  `replaced/${musicSourceKey(genre, tier)}`;

export const APPLE_INVALID_LINK_MESSAGE =
  "That is not an Apple Music playlist link. Copy the link from the playlist's Share menu.";
export const APPLE_EMPTY_PLAYLIST_MESSAGE =
  "That playlist has no songs to play. Add some, or pick another.";
const APPLE_SIGNED_OUT_MESSAGE = "Connect Apple Music first.";

export function describeAppleMusicSource(
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
): MusicSourceView {
  const map = store.load();
  const mark = map[replacedKey(genre, tier)];
  return {
    set: true,
    replaced: mark !== undefined,
    name: mark || null,
  };
}

export async function replaceAppleMusicSource(
  account: AppleMusicAccount,
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
  linkText: string,
): Promise<MusicSourceChange> {
  const ref = parseAppleMusicPlaylistLink(linkText);
  if (!ref) return { ok: false, message: APPLE_INVALID_LINK_MESSAGE };
  const token = account.userToken();
  if (!token) return { ok: false, message: APPLE_SIGNED_OUT_MESSAGE };
  try {
    const playlist = await account.appleMusicLink.playlist(token, ref);
    if (playlist.tracks.length === 0)
      return { ok: false, message: APPLE_EMPTY_PLAYLIST_MESSAGE };
    store.save({
      ...store.load(),
      [musicSourceKey(genre, tier)]: encodeRef(ref),
      [replacedKey(genre, tier)]: playlist.name,
    });
    return { ok: true };
  } catch (e) {
    if (isRejected(e)) account.signedOut();
    return { ok: false, message: appleMusicFailureMessage(e) };
  }
}

export async function unreadableAppleMusicSources(
  account: AppleMusicAccount,
  store: MusicSourceStore,
): Promise<ReadonlySet<string>> {
  const bad = new Set<string>();
  const token = account.userToken();
  if (!token) return bad;
  const map = store.load();
  for (const [key, value] of Object.entries(map)) {
    if (key.startsWith("replaced/")) continue;
    const ref = decodeRef(value);
    if (!ref) {
      bad.add(key);
      continue;
    }
    try {
      const playlist = await account.appleMusicLink.playlist(token, ref);
      if (!playlist.tracks.some((t) => t.durationSeconds > 0)) bad.add(key);
    } catch (e) {
      if (e instanceof AppleMusicError && e.kind === "unavailable")
        bad.add(key);
    }
  }
  return bad;
}

export function resetAppleMusicSource(
  store: MusicSourceStore,
  genre: Genre,
  tier: EnergyTier,
): void {
  const {
    [musicSourceKey(genre, tier)]: _source,
    [replacedKey(genre, tier)]: _name,
    ...rest
  } = store.load();
  store.save(rest);
}

export const APPLE_NO_SOURCE_MESSAGE =
  "A Music Source for this Genre could not be read. Choose Off, or open Settings, then Music, and use Restore on the Music Source that needs repair.";

export async function prepareAppleMusic(options: {
  readonly account: AppleMusicAccount;
  readonly sources: MusicSourceStore;
  readonly genre: Genre;
  readonly player: TokenPlayer;
  readonly wait: (ms: number) => Promise<void>;
  readonly online: boolean;
  readonly suggestedIds?: (genre: Genre, tier: EnergyTier) => string[];
}): Promise<MusicSetup> {
  const { account, genre } = options;
  const suggested = options.suggestedIds ?? suggestedAppleMusicIds;
  if (!options.online) return { kind: "offline" };
  const token = account.userToken();
  if (!token)
    return {
      kind: "problem",
      message: appleMusicFailureMessage(new AppleMusicError("rejected")),
      reconnect: true,
    };
  const map = options.sources.load();
  const link = account.appleMusicLink;
  const tracksFor = async (tier: EnergyTier): Promise<readonly Track[]> => {
    const stored = map[musicSourceKey(genre, tier)];
    const ref = stored ? decodeRef(stored) : null;
    const tracks = ref
      ? (await link.playlist(token, ref)).tracks
      : await link.catalogSongs(suggested(genre, tier));
    return tracks.filter((t) => t.durationSeconds > 0);
  };
  const noSource = {
    kind: "problem",
    message: APPLE_NO_SOURCE_MESSAGE,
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
    if (isRejected(e)) account.signedOut();
    return {
      kind: "problem",
      message: appleMusicFailureMessage(e),
      reconnect: isRejected(e),
    };
  }
  return {
    kind: "ready",
    provider: new AppleMusicProvider(account, options.player, options.wait),
    sources: tiers,
  };
}

export interface FakeAppleMusicLink extends AppleMusicLink {
  authorizeError: AppleMusicError | null;
  catalogError: AppleMusicError | null;
  authorizations: number;
  unauthorizations: number;
  trackSeconds: number;
  catalog: Set<string>;
  playlists: Map<string, { name: string; tracks: string[] }>;
}

export function fakeAppleMusicLink(): FakeAppleMusicLink {
  let n = 0;
  const link: FakeAppleMusicLink = {
    authorizeError: null,
    catalogError: null,
    authorizations: 0,
    unauthorizations: 0,
    trackSeconds: 180,
    catalog: new Set(),
    playlists: new Map(),
    async authorize() {
      link.authorizations++;
      if (link.authorizeError) throw link.authorizeError;
      return `music-user-${++n}`;
    },
    async unauthorize() {
      link.unauthorizations++;
    },
    async catalogSongs(ids) {
      if (link.catalogError) throw link.catalogError;
      return ids
        .filter((id) => link.catalog.has(id))
        .map((id) => ({ id, durationSeconds: link.trackSeconds }));
    },
    async playlist(_token, ref) {
      if (link.catalogError) throw link.catalogError;
      const found = link.playlists.get(`${ref.kind}:${ref.id}`);
      if (!found) throw new AppleMusicError("unavailable");
      return {
        name: found.name,
        tracks: found.tracks.map((id) => ({
          id,
          durationSeconds: link.trackSeconds,
        })),
      };
    },
  };
  return link;
}
