/**
 * The sign-in side of the Spotify adapter (ADR 0009). PKCE runs in the browser
 * with no client secret and no server. The browser end sits behind
 * SpotifyLink so the adapter is tested over a fake link. The sign-in is kept in
 * a SpotifyTokenStore that is separate from the Library, so it never reaches a
 * backup, Ride File or export.
 */

export interface SpotifyTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Epoch milliseconds when the access token stops working. */
  readonly expiresAt: number;
  /** Permissions Spotify granted, space separated. Absent on sign-ins made before playlists were added. */
  readonly scope?: string;
}

/** The permission to create the Rider's private playlists. */
export const PLAYLIST_SCOPE = "playlist-modify-private";

/** What went wrong when talking to Spotify. */
export type SpotifyFailureKind =
  | "denied" // the Rider declined the sign-in
  | "rejected" // Spotify refuses the token or refresh token: sign in again
  | "unavailable"; // network failure or outage

export class SpotifyError extends Error {
  constructor(
    readonly kind: SpotifyFailureKind,
    message = kind,
  ) {
    super(message);
  }
}

export interface SpotifyLink {
  /** Runs the PKCE sign-in. Throws SpotifyError. */
  signIn(): Promise<SpotifyTokens>;
  /** Exchanges a refresh token for new tokens. Throws SpotifyError. */
  refresh(refreshToken: string): Promise<SpotifyTokens>;
  /** The account's plan, as Spotify names it ("premium", "free", ...). */
  product(accessToken: string): Promise<string>;
  /** The Rider's own playlists. Throws SpotifyError. */
  ownPlaylists(accessToken: string): Promise<SpotifyPlaylistRef[]>;
  /** Track IDs already in a playlist. Throws SpotifyError. */
  playlistTrackIds(accessToken: string, playlistId: string): Promise<string[]>;
  /** The tracks of a playlist with their lengths. Throws SpotifyError. */
  playlistTracks(
    accessToken: string,
    playlistId: string,
  ): Promise<SpotifyTrackInfo[]>;
  /** Creates a private playlist in the Rider's account and returns its ID. Throws SpotifyError. */
  createPlaylist(accessToken: string, name: string): Promise<string>;
  /** Adds tracks to a playlist. Throws SpotifyError. */
  addTracks(
    accessToken: string,
    playlistId: string,
    trackIds: readonly string[],
  ): Promise<void>;
}

export interface SpotifyTrackInfo {
  readonly id: string;
  readonly durationSeconds: number;
}

export interface SpotifyPlaylistRef {
  readonly id: string;
  readonly name: string;
}

export interface SpotifyTokenStore {
  load(): SpotifyTokens | null;
  save(tokens: SpotifyTokens): void;
  clear(): void;
}

export function memoryTokenStore(
  initial: SpotifyTokens | null = null,
): SpotifyTokenStore {
  let tokens = initial;
  return {
    load: () => tokens,
    save(t) {
      tokens = t;
    },
    clear() {
      tokens = null;
    },
  };
}

export type SpotifyStatus =
  | "connected"
  | "not-connected"
  /** Signed in, but the account is not Premium: music cannot play. */
  | "needs-premium";

export type ConnectResult =
  | { readonly ok: true; readonly status: SpotifyStatus }
  | { readonly ok: false; readonly message: string };

export const PREMIUM_MESSAGE = "Music needs Spotify Premium.";

const REFRESH_MARGIN_MS = 60_000;

/** The Rider's Spotify sign-in: connect, refresh behind the scenes, disconnect. */
export class SpotifyAccount {
  private status_: SpotifyStatus;
  private readonly failureListeners = new Set<(message: string) => void>();

  constructor(
    private readonly link: SpotifyLink,
    private readonly store: SpotifyTokenStore,
    private readonly now: () => number = Date.now,
  ) {
    this.status_ = store.load() ? "connected" : "not-connected";
  }

  /** True when the stored sign-in may create private playlists. Older sign-ins may not. */
  get canCreatePlaylists(): boolean {
    return (
      this.store.load()?.scope?.split(" ").includes(PLAYLIST_SCOPE) ?? false
    );
  }

  /** The link, for the playlist calls that need an access token. */
  get spotifyLink(): SpotifyLink {
    return this.link;
  }

  get status(): SpotifyStatus {
    return this.status_;
  }

  /** True while Spotify can play (signed in with Premium). */
  get connected(): boolean {
    return this.status_ === "connected";
  }

  async connect(): Promise<ConnectResult> {
    try {
      const tokens = await this.link.signIn();
      const product = await this.link.product(tokens.accessToken);
      if (product !== "premium") {
        this.drop();
        this.status_ = "needs-premium";
        return { ok: false, message: PREMIUM_MESSAGE };
      }
      this.store.save(tokens);
      this.status_ = "connected";
      return { ok: true, status: "connected" };
    } catch (e) {
      this.drop();
      return { ok: false, message: failureMessage(e) };
    }
  }

  disconnect(): void {
    this.drop();
  }

  /** A working access token, refreshed first if it is about to expire. Null once the sign-in is lost. */
  async accessToken(): Promise<string | null> {
    const tokens = this.store.load();
    if (!tokens) return null;
    if (tokens.expiresAt - this.now() > REFRESH_MARGIN_MS)
      return tokens.accessToken;
    try {
      const fresh = await this.link.refresh(tokens.refreshToken);
      this.store.save(fresh);
      return fresh.accessToken;
    } catch (e) {
      // An outage is not a lost sign-in: keep it and report a failure.
      const outage = e instanceof SpotifyError && e.kind === "unavailable";
      if (!outage) this.drop();
      this.report(failureMessage(e));
      return null;
    }
  }

  /** Failures to play, as the music provider reports them; returns an unsubscribe function. */
  onFailure(listener: (message: string) => void): () => void {
    this.failureListeners.add(listener);
    return () => void this.failureListeners.delete(listener);
  }

  private report(message: string) {
    for (const l of this.failureListeners) l(message);
  }

  private drop() {
    this.store.clear();
    this.status_ = "not-connected";
  }
}

/** Maps a Spotify failure to the words a Rider and the provider's failure reports use. */
export function failureMessage(e: unknown): string {
  if (e instanceof SpotifyError) {
    switch (e.kind) {
      case "denied":
        return "Spotify sign-in was cancelled.";
      case "rejected":
        return "Spotify sign-in expired. Connect Spotify again.";
      case "unavailable":
        return "Spotify could not be reached.";
    }
  }
  return "Spotify could not be reached.";
}

/** A scripted link for tests. */
export interface FakeSpotifyLink extends SpotifyLink {
  plan: string;
  signInError: SpotifyError | null;
  refreshError: SpotifyError | null;
  refreshes: string[];
  signIns: number;
  /** Scope the fake grants at sign-in. */
  grantedScope: string;
  /** Length in seconds of every track in the fake account. */
  trackSeconds: number;
  /** Playlists in the fake account, by ID. */
  playlists: Map<string, { name: string; tracks: string[] }>;
  /** Fails the next playlist calls with this error (cleared by the test). */
  playlistError: SpotifyError | null;
  /** Makes addTracks fail after this many more successful calls (null: never). */
  failAddTracksAfter: number | null;
}

export function fakeSpotifyLink(now: () => number = Date.now): FakeSpotifyLink {
  let n = 0;
  const issue = (): SpotifyTokens => ({
    accessToken: `access-${++n}`,
    refreshToken: `refresh-${n}`,
    expiresAt: now() + 3_600_000,
    scope: link.grantedScope,
  });
  let ids = 0;
  const link: FakeSpotifyLink = {
    plan: "premium",
    signInError: null,
    refreshError: null,
    refreshes: [],
    signIns: 0,
    grantedScope: `streaming ${PLAYLIST_SCOPE}`,
    trackSeconds: 180,
    playlists: new Map(),
    playlistError: null,
    failAddTracksAfter: null,
    async signIn() {
      link.signIns++;
      if (link.signInError) throw link.signInError;
      return issue();
    },
    async refresh(refreshToken) {
      link.refreshes.push(refreshToken);
      if (link.refreshError) throw link.refreshError;
      return issue();
    },
    async product() {
      return link.plan;
    },
    async ownPlaylists() {
      if (link.playlistError) throw link.playlistError;
      return [...link.playlists].map(([id, p]) => ({ id, name: p.name }));
    },
    async playlistTrackIds(_token, playlistId) {
      if (link.playlistError) throw link.playlistError;
      return [...(link.playlists.get(playlistId)?.tracks ?? [])];
    },
    async playlistTracks(_token, playlistId) {
      if (link.playlistError) throw link.playlistError;
      return (link.playlists.get(playlistId)?.tracks ?? []).map((id) => ({
        id,
        durationSeconds: link.trackSeconds,
      }));
    },
    async createPlaylist(_token, name) {
      if (link.playlistError) throw link.playlistError;
      const id = `playlist-${++ids}`;
      link.playlists.set(id, { name, tracks: [] });
      return id;
    },
    async addTracks(_token, playlistId, trackIds) {
      if (link.playlistError) throw link.playlistError;
      if (link.failAddTracksAfter !== null) {
        if (link.failAddTracksAfter <= 0) throw new SpotifyError("unavailable");
        link.failAddTracksAfter--;
      }
      link.playlists.get(playlistId)?.tracks.push(...trackIds);
    },
  };
  return link;
}
