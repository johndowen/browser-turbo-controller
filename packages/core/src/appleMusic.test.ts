import { describe, expect, it } from "vitest";
import {
  APPLE_EMPTY_PLAYLIST_MESSAGE,
  APPLE_INVALID_LINK_MESSAGE,
  APPLE_NO_SOURCE_MESSAGE,
  AppleMusicAccount,
  AppleMusicError,
  AppleMusicProvider,
  appleMusicFailureMessage,
  connectedMusicService,
  connectOnly,
  describeAppleMusicSource,
  type EnergyTier,
  failureMessage,
  fakeAppleMusicLink,
  fakeSpotifyLink,
  fakeTokenPlayer,
  memoryAppleMusicTokenStore,
  memoryMusicSourceStore,
  memoryRideFile,
  memoryTokenStore,
  parseAppleMusicPlaylistLink,
  prepareAppleMusic,
  Ride,
  replaceAppleMusicSource,
  resetAppleMusicSource,
  SpotifyAccount,
  SpotifyError,
  SpotifyMusicProvider,
  SUBSCRIPTION_MESSAGE,
  SUGGESTED_TRACKS,
  simulatedTurbo,
  suggestedAppleMusicIds,
  unreadableAppleMusicSources,
} from "./index.js";
import { parseRideLines } from "./ride.js";

const settle = async () => {
  for (let i = 0; i < 500; i++) await Promise.resolve();
};
const TIERS: readonly EnergyTier[] = ["easy", "steady", "hard", "all-out"];
const suggestedIds = (_genre: string, tier: EnergyTier) => [
  `${tier}-1`,
  `${tier}-2`,
];

async function connected() {
  const link = fakeAppleMusicLink();
  for (const tier of TIERS)
    for (const id of suggestedIds("rock", tier)) link.catalog.add(id);
  const account = new AppleMusicAccount(link, memoryAppleMusicTokenStore());
  await account.connect();
  const sources = memoryMusicSourceStore();
  const player = fakeTokenPlayer();
  const prepare = () =>
    prepareAppleMusic({
      account,
      sources,
      genre: "rock",
      player,
      wait: async () => {},
      online: true,
      suggestedIds,
    });
  return { link, account, sources, player, prepare };
}

describe("Apple Music sign-in", () => {
  it("connects, keeps the sign-in in its store, and disconnects", async () => {
    const link = fakeAppleMusicLink();
    const store = memoryAppleMusicTokenStore();
    const account = new AppleMusicAccount(link, store);
    expect(account.status).toBe("not-connected");
    expect(await account.connect()).toEqual({ ok: true });
    expect(account.status).toBe("connected");
    expect(store.load()).toBe("music-user-1");
    account.disconnect();
    await settle();
    expect(account.connected).toBe(false);
    expect(link.unauthorizations).toBe(1);
  });

  it("maps each sign-in failure to a plain message and stays not connected", async () => {
    const cases: [AppleMusicError["kind"], RegExp][] = [
      ["denied", /cancelled/],
      ["not-configured", /not set up in this copy of the app/],
      ["no-subscription", /Apple Music subscription/],
      ["unavailable", /could not be reached/],
    ];
    for (const [kind, message] of cases) {
      const link = fakeAppleMusicLink();
      link.authorizeError = new AppleMusicError(kind);
      const account = new AppleMusicAccount(link, memoryAppleMusicTokenStore());
      const result = await account.connect();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toMatch(message);
      expect(account.connected).toBe(false);
    }
    expect(appleMusicFailureMessage(new Error("x"))).toMatch(
      /could not be reached/,
    );
  });
});

describe("one Music Service at a time", () => {
  it("connecting Apple Music disconnects Spotify, and the reverse", async () => {
    const spotify = new SpotifyAccount(fakeSpotifyLink(), memoryTokenStore());
    const apple = new AppleMusicAccount(
      fakeAppleMusicLink(),
      memoryAppleMusicTokenStore(),
    );
    await spotify.connect();
    expect(connectedMusicService({ spotify, appleMusic: apple })).toBe(
      "spotify",
    );
    await connectOnly(() => apple.connect(), [spotify]);
    expect(spotify.connected).toBe(false);
    expect(connectedMusicService({ spotify, appleMusic: apple })).toBe(
      "apple-music",
    );
    await connectOnly(() => spotify.connect(), [apple]);
    expect(apple.connected).toBe(false);
    expect(connectedMusicService({ spotify, appleMusic: apple })).toBe(
      "spotify",
    );
  });

  it("a failed connection leaves the other service connected", async () => {
    const spotify = new SpotifyAccount(fakeSpotifyLink(), memoryTokenStore());
    await spotify.connect();
    const link = fakeAppleMusicLink();
    link.authorizeError = new AppleMusicError("denied");
    const apple = new AppleMusicAccount(link, memoryAppleMusicTokenStore());
    await connectOnly(() => apple.connect(), [spotify]);
    expect(spotify.connected).toBe(true);
    expect(connectedMusicService({ spotify, appleMusic: apple })).toBe(
      "spotify",
    );
  });
});

describe("Apple Music playlist links", () => {
  it("reads catalog, shared and library playlist links", () => {
    expect(
      parseAppleMusicPlaylistLink(
        "https://music.apple.com/gb/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb",
      ),
    ).toEqual({ kind: "catalog", id: "pl.f4d106fed2bd41149aaacabb233eb5eb" });
    expect(
      parseAppleMusicPlaylistLink(
        "https://music.apple.com/gb/playlist/my-mix/pl.u-AkAmPlyUxXzP7a?ls=1",
      ),
    ).toEqual({ kind: "catalog", id: "pl.u-AkAmPlyUxXzP7a" });
    expect(
      parseAppleMusicPlaylistLink(
        "https://music.apple.com/library/playlist/p.ZOAXxZRuMVbpo2",
      ),
    ).toEqual({ kind: "library", id: "p.ZOAXxZRuMVbpo2" });
  });

  it("rejects anything that is not an Apple Music playlist link", () => {
    for (const text of [
      "",
      "pl.f4d106fed2bd",
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
      "https://music.apple.com/gb/album/x/1440857781",
    ])
      expect(parseAppleMusicPlaylistLink(text)).toBeNull();
  });
});

describe("preparing Apple Music for a Ride", () => {
  it("draws each tier from the suggested tracks by default, writing nothing to the library", async () => {
    const { prepare } = await connected();
    const setup = await prepare();
    expect(setup.kind).toBe("ready");
    if (setup.kind !== "ready") return;
    expect(setup.provider).toBeInstanceOf(AppleMusicProvider);
    expect(setup.sources.easy.map((t) => t.id)).toEqual(["easy-1", "easy-2"]);
    expect(setup.sources["all-out"].map((t) => t.id)).toEqual([
      "all-out-1",
      "all-out-2",
    ]);
  });

  it("uses a replaced Music Source, and Reset goes back to the suggested tracks", async () => {
    const { link, account, sources, prepare } = await connected();
    link.playlists.set("library:p.mine", {
      name: "Mine",
      tracks: ["m1", "m2"],
    });
    const changed = await replaceAppleMusicSource(
      account,
      sources,
      "rock",
      "hard",
      "https://music.apple.com/library/playlist/p.mine",
    );
    expect(changed).toEqual({ ok: true });
    expect(describeAppleMusicSource(sources, "rock", "hard")).toEqual({
      set: true,
      replaced: true,
      name: "Mine",
    });
    let setup = await prepare();
    expect(
      setup.kind === "ready" && setup.sources.hard.map((t) => t.id),
    ).toEqual(["m1", "m2"]);
    resetAppleMusicSource(sources, "rock", "hard");
    expect(describeAppleMusicSource(sources, "rock", "hard").replaced).toBe(
      false,
    );
    setup = await prepare();
    expect(
      setup.kind === "ready" && setup.sources.hard.map((t) => t.id),
    ).toEqual(["hard-1", "hard-2"]);
  });

  it("rejects a bad link or an empty playlist and leaves the Music Source alone", async () => {
    const { link, account, sources } = await connected();
    link.playlists.set("catalog:pl.empty", { name: "Empty", tracks: [] });
    expect(
      await replaceAppleMusicSource(account, sources, "rock", "easy", "nope"),
    ).toEqual({ ok: false, message: APPLE_INVALID_LINK_MESSAGE });
    expect(
      await replaceAppleMusicSource(
        account,
        sources,
        "rock",
        "easy",
        "https://music.apple.com/gb/playlist/empty/pl.empty",
      ),
    ).toEqual({ ok: false, message: APPLE_EMPTY_PLAYLIST_MESSAGE });
    expect(
      (
        await replaceAppleMusicSource(
          account,
          sources,
          "rock",
          "easy",
          "https://music.apple.com/gb/playlist/gone/pl.gone",
        )
      ).ok,
    ).toBe(false);
    expect(sources.load()).toEqual({});
  });

  it("reports a tier with no playable tracks", async () => {
    const { link, prepare } = await connected();
    link.catalog.delete("steady-1");
    link.catalog.delete("steady-2");
    expect(await prepare()).toEqual({
      kind: "problem",
      message: APPLE_NO_SOURCE_MESSAGE,
      reconnect: false,
    });
  });

  it("is quietly off when offline", async () => {
    const { account, sources, player } = await connected();
    expect(
      await prepareAppleMusic({
        account,
        sources,
        genre: "rock",
        player,
        wait: async () => {},
        online: false,
        suggestedIds,
      }),
    ).toEqual({ kind: "offline" });
  });

  it("asks the Rider to connect again when the sign-in is rejected", async () => {
    const { link, account, prepare } = await connected();
    link.catalogError = new AppleMusicError("rejected");
    const setup = await prepare();
    expect(setup).toEqual({
      kind: "problem",
      message: appleMusicFailureMessage(new AppleMusicError("rejected")),
      reconnect: true,
    });
    expect(account.connected).toBe(false);
    expect(await prepare()).toMatchObject({ kind: "problem", reconnect: true });
  });

  it("says plainly when there is no subscription", async () => {
    const { link, prepare } = await connected();
    link.catalogError = new AppleMusicError("no-subscription");
    expect(await prepare()).toEqual({
      kind: "problem",
      message: SUBSCRIPTION_MESSAGE,
      reconnect: false,
    });
  });
});

describe("Apple Music provider (fake player)", () => {
  async function provider() {
    const { account, player } = await connected();
    return {
      account,
      player,
      provider: new AppleMusicProvider(account, player, async () => {}),
    };
  }

  it("plays at an offset, fades, pauses, resumes and sets volume", async () => {
    const { provider: p, player } = await provider();
    p.play("t1", 42);
    await settle();
    p.setVolume(0.5);
    p.setMuted(true);
    p.setMuted(false);
    p.pause();
    p.resume();
    p.fadeOut();
    await settle();
    const kinds = player.calls.map((c) => c.type);
    expect(player.calls[0]).toEqual({ type: "setVolume", volume: 0 });
    expect(player.calls[1]).toEqual({
      type: "play",
      trackId: "t1",
      offset: 42,
    });
    expect(kinds).toContain("resume");
    expect(kinds.filter((k) => k === "pause")).toHaveLength(2);
    expect(player.calls.at(-1)).toEqual({ type: "pause" });
  });

  it("a rejected sign-in signs the Rider out, and nothing later plays without one", async () => {
    const { provider: p, player, account } = await provider();
    const messages: string[] = [];
    p.onFailure((m) => messages.push(m));
    player.broken = new AppleMusicError("rejected");
    p.play("t1", 0);
    p.play("t2", 0);
    await settle();
    expect(messages).toEqual([
      appleMusicFailureMessage(new AppleMusicError("rejected")),
      appleMusicFailureMessage(new AppleMusicError("rejected")),
    ]);
    expect(account.connected).toBe(false);
    expect(player.calls).toEqual([]);
  });

  it("maps a missing subscription during playback to the plain message", async () => {
    const { provider: p, player, account } = await provider();
    const messages: string[] = [];
    p.onFailure((m) => messages.push(m));
    player.broken = new AppleMusicError("no-subscription");
    p.play("t1", 0);
    await settle();
    expect(messages).toEqual([SUBSCRIPTION_MESSAGE]);
    expect(account.connected).toBe(true);
  });
});

describe("edge cases", () => {
  it("a signed-out Rider gets the connect-again message, for Apple Music and Spotify alike", async () => {
    const { account, player } = await connected();
    account.signedOut();
    const apple = new AppleMusicProvider(account, player, async () => {});
    const spotify = new SpotifyMusicProvider(
      new SpotifyAccount(fakeSpotifyLink(), memoryTokenStore()),
      fakeTokenPlayer(),
      async () => {},
    );
    const messages: string[] = [];
    apple.onFailure((m) => messages.push(m));
    spotify.onFailure((m) => messages.push(m));
    apple.play("t1", 0);
    spotify.play("t1", 0);
    await settle();
    expect(messages).toEqual([
      appleMusicFailureMessage(new AppleMusicError("rejected")),
      failureMessage(new SpotifyError("rejected")),
    ]);
  });

  it("falls back to the suggested tracks when a stored Music Source is unreadable", async () => {
    const { sources, prepare } = await connected();
    sources.save({ "rock/easy": "nonsense", "rock/steady": "radio:x" });
    const setup = await prepare();
    expect(
      setup.kind === "ready" && setup.sources.easy.map((t) => t.id),
    ).toEqual(["easy-1", "easy-2"]);
  });

  it("the shipped suggested tracks give only their Apple Music IDs", () => {
    const ids = suggestedAppleMusicIds("rock", "easy");
    const expected = SUGGESTED_TRACKS.rock.easy.flatMap((t) =>
      t.appleMusicId ? [t.appleMusicId] : [],
    );
    expect(ids).toEqual(expected);
  });

  it("every shipped Apple Music ID is a catalog song ID, used once", () => {
    const all = Object.values(SUGGESTED_TRACKS).flatMap((tiers) =>
      Object.values(tiers).flatMap((tracks) =>
        tracks.flatMap((t) => (t.appleMusicId ? [t.appleMusicId] : [])),
      ),
    );
    for (const id of all) expect(id).toMatch(/^\d+$/);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("the Ride File names the Music Service", () => {
  it("records the service on the soundtrack plan line", async () => {
    const { prepare } = await connected();
    const setup = await prepare();
    if (setup.kind !== "ready") throw new Error("not ready");
    const turbo = simulatedTurbo();
    const file = memoryRideFile();
    const result = Ride.start({
      name: "W",
      text: "-4m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => 1_700_000_000_000 },
      file,
      music: {
        provider: setup.provider,
        genre: "rock",
        service: "apple-music",
        sources: setup.sources,
      },
    });
    expect(result.ok).toBe(true);
    const plan = parseRideLines(file.lines()).find(
      (l) => l.type === "soundtrack-plan",
    );
    expect(plan).toMatchObject({ service: "apple-music", genre: "rock" });
  });
});

describe("Apple Music repair in Settings", () => {
  it("a deleted replaced playlist needs repair and Reset clears it", async () => {
    const link = fakeAppleMusicLink();
    link.playlists.set("library:p.abc", { name: "Mine", tracks: ["s1"] });
    const account = new AppleMusicAccount(link, memoryAppleMusicTokenStore());
    await account.connect();
    const store = memoryMusicSourceStore();
    const r = await replaceAppleMusicSource(
      account,
      store,
      "rock",
      "hard",
      "https://music.apple.com/library/playlist/x/p.abc",
    );
    expect(r.ok).toBe(true);
    expect((await unreadableAppleMusicSources(account, store)).size).toBe(0);
    link.playlists.delete("library:p.abc");
    expect(await unreadableAppleMusicSources(account, store)).toEqual(
      new Set(["rock/hard"]),
    );
    resetAppleMusicSource(store, "rock", "hard");
    expect((await unreadableAppleMusicSources(account, store)).size).toBe(0);
  });
});
