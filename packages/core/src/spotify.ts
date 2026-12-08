export interface SpotifyTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: number;
  readonly scope?: string;
}

export const PLAYLIST_SCOPE = "playlist-modify-private";

export const REQUIRED_SCOPES: readonly string[] = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-modify-playback-state",
  "user-read-playback-state",
  "playlist-read-private",
  PLAYLIST_SCOPE,
];

export type SpotifyFailureKind =
  | "denied"
  | "rejected"
  | "forbidden"
  | "blocked"
  | "not-configured"
  | "premium"
  | "player"
  | "unavailable";

export class SpotifyError extends Error {
  constructor(
    readonly kind: SpotifyFailureKind,
    message: string = kind,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SpotifySignInOptions {
  readonly forceConsent?: boolean;
}

export interface SpotifyLink {
  signIn(options?: SpotifySignInOptions): Promise<SpotifyTokens>;
  refresh(refreshToken: string): Promise<SpotifyTokens>;
  product(accessToken: string): Promise<string | undefined>;
  ownPlaylists(accessToken: string): Promise<SpotifyPlaylistRef[]>;
  playlistTrackIds(accessToken: string, playlistId: string): Promise<string[]>;
  playlistTracks(
    accessToken: string,
    playlistId: string,
  ): Promise<SpotifyTrackInfo[]>;
  createPlaylist(accessToken: string, name: string): Promise<string>;
  unfollowPlaylist(accessToken: string, playlistId: string): Promise<void>;
  addTracks(
    accessToken: string,
    playlistId: string,
    trackIds: readonly string[],
  ): Promise<void>;
}

export interface SpotifyTrackInfo {
  readonly id: string;
  readonly durationSeconds: number;
  readonly title?: string;
  readonly artist?: string;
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

export type SpotifyStatus = "connected" | "not-connected" | "needs-premium";

export type ConnectResult =
  | { readonly ok: true; readonly status: SpotifyStatus }
  | { readonly ok: false; readonly message: string };

export const PREMIUM_MESSAGE = "Music needs Spotify Premium.";

const REFRESH_MARGIN_MS = 60_000;

function grantsAll(scope: string | undefined): boolean {
  const granted = scope?.split(" ") ?? [];
  return REQUIRED_SCOPES.every((s) => granted.includes(s));
}

export interface ConnectRefusal {
  readonly status: number | undefined;
  readonly productPresent: boolean;
  readonly product?: string;
}

export class SpotifyAccount {
  private status_: SpotifyStatus;
  private needsConsent_ = false;
  private readonly failureListeners = new Set<(message: string) => void>();
  private readonly refusalListeners = new Set<(d: ConnectRefusal) => void>();

  constructor(
    private readonly link: SpotifyLink,
    private readonly store: SpotifyTokenStore,
    private readonly now: () => number = Date.now,
  ) {
    this.status_ = "not-connected";
    this.refresh();
  }

  get hasAllPermissions(): boolean {
    return grantsAll(this.store.load()?.scope);
  }

  get needsConsent(): boolean {
    return this.needsConsent_;
  }

  get spotifyLink(): SpotifyLink {
    return this.link;
  }

  refresh(): void {
    const tokens = this.store.load();
    if (!tokens) this.status_ = "not-connected";
    else if (tokens.scope !== undefined && !grantsAll(tokens.scope)) {
      this.needsConsent_ = true;
      this.status_ = "not-connected";
    } else if (this.status_ === "not-connected") this.status_ = "connected";
  }

  get status(): SpotifyStatus {
    return this.status_;
  }

  get connected(): boolean {
    return this.status_ === "connected";
  }

  private consentOptions(): SpotifySignInOptions | undefined {
    const storedWithoutAllPermissions =
      this.store.load() !== null && !this.hasAllPermissions;
    return this.needsConsent_ || storedWithoutAllPermissions
      ? { forceConsent: true }
      : undefined;
  }

  async connect(): Promise<ConnectResult> {
    try {
      const tokens = await this.link.signIn(this.consentOptions());
      if (!grantsAll(tokens.scope)) throw new SpotifyError("forbidden");
      const product = await this.link.product(tokens.accessToken);
      if (product === "free" || product === "open") {
        this.refused({ status: 200, productPresent: true, product });
        this.drop();
        this.status_ = "needs-premium";
        return { ok: false, message: PREMIUM_MESSAGE };
      }
      this.store.save(tokens);
      this.status_ = "connected";
      this.needsConsent_ = false;
      return { ok: true, status: "connected" };
    } catch (e) {
      this.refused({
        status: e instanceof SpotifyError ? e.status : undefined,
        productPresent: false,
      });
      this.drop();
      this.needsConsent_ = e instanceof SpotifyError && e.kind === "forbidden";
      return { ok: false, message: failureMessage(e) };
    }
  }

  disconnect(): void {
    this.drop();
  }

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
      const outage = e instanceof SpotifyError && e.kind === "unavailable";
      if (!outage) this.drop();
      this.report(failureMessage(e));
      return null;
    }
  }

  onFailure(listener: (message: string) => void): () => void {
    this.failureListeners.add(listener);
    return () => void this.failureListeners.delete(listener);
  }

  onConnectRefusal(listener: (d: ConnectRefusal) => void): () => void {
    this.refusalListeners.add(listener);
    return () => void this.refusalListeners.delete(listener);
  }

  private refused(d: ConnectRefusal) {
    for (const l of this.refusalListeners) l(d);
  }

  private report(message: string) {
    for (const l of this.failureListeners) l(message);
  }

  private drop() {
    this.store.clear();
    this.status_ = "not-connected";
  }
}

export function failureMessage(e: unknown): string {
  if (e instanceof SpotifyError) {
    switch (e.kind) {
      case "denied":
        return "Spotify sign-in was cancelled.";
      case "rejected":
        return "Spotify sign-in expired. Connect Spotify again.";
      case "forbidden":
        return "Spotify needs more permission. Connect Spotify again and accept every permission it asks for.";
      case "blocked":
        return "The Spotify sign-in window was blocked. Allow pop-ups for this site, then try again.";
      case "not-configured":
        return "Spotify is not set up in this copy of the app.";
      case "premium":
        return PREMIUM_MESSAGE;
      case "player":
        return "The Spotify player could not start.";
      case "unavailable":
        return "Spotify could not be reached.";
    }
  }
  return "Spotify could not be reached.";
}

export interface FakeSpotifyLink extends SpotifyLink {
  plan: string | undefined;
  signInError: SpotifyError | null;
  consentForced: number;
  refreshError: SpotifyError | null;
  refreshes: string[];
  signIns: number;
  grantedScope: string;
  trackSeconds: number;
  playlists: Map<string, { name: string; tracks: string[] }>;
  playlistError: SpotifyError | null;
  failAddTracksAfter: number | null;
  failUnfollow: Set<string>;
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
    consentForced: 0,
    refreshError: null,
    refreshes: [],
    signIns: 0,
    grantedScope: REQUIRED_SCOPES.join(" "),
    trackSeconds: 180,
    playlists: new Map(),
    playlistError: null,
    failAddTracksAfter: null,
    failUnfollow: new Set(),
    async signIn(options) {
      link.signIns++;
      if (options?.forceConsent) link.consentForced++;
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
    async unfollowPlaylist(_token, playlistId) {
      if (link.playlistError) throw link.playlistError;
      if (link.failUnfollow.has(playlistId))
        throw new SpotifyError("unavailable");
      link.playlists.delete(playlistId);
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
