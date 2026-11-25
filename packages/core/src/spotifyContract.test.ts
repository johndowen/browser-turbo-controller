import { describe, expect, it } from "vitest";
import {
  failureMessage,
  fakeSpotifyLink,
  memoryTokenStore,
  PREMIUM_MESSAGE,
  REQUIRED_SCOPES,
  SpotifyAccount,
  SpotifyError,
} from "./index.js";

function setup() {
  let clock = 1_000_000;
  const link = fakeSpotifyLink(() => clock);
  const store = memoryTokenStore();
  const account = new SpotifyAccount(link, store, () => clock);
  return {
    link,
    store,
    account,
    advance(ms: number) {
      clock += ms;
    },
  };
}

describe("Spotify adapter contract (fake link)", () => {
  it("starts not connected and connects with a Premium account", async () => {
    const { account, store } = setup();
    expect(account.status).toBe("not-connected");
    expect(await account.connect()).toEqual({ ok: true, status: "connected" });
    expect(account.connected).toBe(true);
    expect(store.load()?.accessToken).toBe("access-1");
  });

  it("is connected on a later visit when a sign-in is stored", () => {
    const link = fakeSpotifyLink();
    const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 1 };
    expect(new SpotifyAccount(link, memoryTokenStore(tokens)).status).toBe(
      "connected",
    );
  });

  it("tells a non-Premium Rider plainly and keeps no sign-in", async () => {
    const { account, link, store } = setup();
    link.plan = "free";
    expect(await account.connect()).toEqual({
      ok: false,
      message: PREMIUM_MESSAGE,
    });
    expect(PREMIUM_MESSAGE).toBe("Music needs Spotify Premium.");
    expect(account.status).toBe("needs-premium");
    expect(account.connected).toBe(false);
    expect(store.load()).toBeNull();
  });

  it("maps a cancelled sign-in and an outage to messages", async () => {
    const { account, link } = setup();
    link.signInError = new SpotifyError("denied");
    expect(await account.connect()).toEqual({
      ok: false,
      message: "Spotify sign-in was cancelled.",
    });
    link.signInError = new SpotifyError("unavailable");
    expect(await account.connect()).toEqual({
      ok: false,
      message: "Spotify could not be reached.",
    });
    expect(account.status).toBe("not-connected");
  });

  it("hands out the stored token while it is fresh, without refreshing", async () => {
    const { account, link } = setup();
    await account.connect();
    expect(await account.accessToken()).toBe("access-1");
    expect(link.refreshes).toEqual([]);
  });

  it("refreshes an expired sign-in silently", async () => {
    const { account, link, advance } = setup();
    await account.connect();
    const failures: string[] = [];
    account.onFailure((m) => failures.push(m));
    advance(3_600_000);
    expect(await account.accessToken()).toBe("access-2");
    expect(link.refreshes).toEqual(["refresh-1"]);
    expect(account.connected).toBe(true);
    expect(failures).toEqual([]);
  });

  it("shows not connected when Spotify rejects the refresh", async () => {
    const { account, link, advance, store } = setup();
    await account.connect();
    const failures: string[] = [];
    account.onFailure((m) => failures.push(m));
    link.refreshError = new SpotifyError("rejected");
    advance(3_600_000);
    expect(await account.accessToken()).toBeNull();
    expect(account.status).toBe("not-connected");
    expect(store.load()).toBeNull();
    expect(failures).toEqual([
      "Spotify sign-in expired. Connect Spotify again.",
    ]);
  });

  it("keeps the sign-in through an outage during refresh", async () => {
    const { account, link, advance } = setup();
    await account.connect();
    const failures: string[] = [];
    account.onFailure((m) => failures.push(m));
    link.refreshError = new SpotifyError("unavailable");
    advance(3_600_000);
    expect(await account.accessToken()).toBeNull();
    expect(account.connected).toBe(true);
    expect(failures).toEqual(["Spotify could not be reached."]);
  });

  it("disconnects and forgets the sign-in", async () => {
    const { account, store } = setup();
    await account.connect();
    account.disconnect();
    expect(account.status).toBe("not-connected");
    expect(store.load()).toBeNull();
    expect(await account.accessToken()).toBeNull();
  });

  it("creates a playlist and adds tracks over the link", async () => {
    const { account, link } = setup();
    await account.connect();
    const token = await account.accessToken();
    if (!token) throw new Error("expected an access token");
    const id = await link.createPlaylist(token, "Mine");
    await link.addTracks(token, id, ["a", "b"]);
    expect(await link.ownPlaylists(token)).toEqual([{ id, name: "Mine" }]);
    expect(await link.playlistTrackIds(token, id)).toEqual(["a", "b"]);
  });

  it("knows whether the sign-in has every permission the app needs", async () => {
    const { account, link } = setup();
    await account.connect();
    expect(account.hasAllPermissions).toBe(true);
    link.grantedScope = "streaming playlist-modify-private";
    expect((await account.connect()).ok).toBe(false);
    expect(account.hasAllPermissions).toBe(false);
  });

  it("recovers from a missing-permission error: error, retry, success", async () => {
    const { account, link, store } = setup();
    link.signInError = new SpotifyError("forbidden", "insufficient_scope");
    const failed = await account.connect();
    expect(failed).toEqual({
      ok: false,
      message: failureMessage(new SpotifyError("forbidden")),
    });
    expect(account.status).toBe("not-connected");
    expect(account.needsConsent).toBe(true);
    link.signInError = null;
    const retried = await account.connect();
    expect(retried.ok).toBe(true);
    expect(link.consentForced).toBe(1);
    expect(account.status).toBe("connected");
    expect(account.needsConsent).toBe(false);
    expect(store.load()).not.toBeNull();
  });

  it("treats a connection granted fewer permissions than the app needs as not connected", async () => {
    const { account, link, store } = setup();
    link.grantedScope = "streaming playlist-modify-private";
    const result = await account.connect();
    expect(result.ok).toBe(false);
    expect(account.status).toBe("not-connected");
    expect(account.needsConsent).toBe(true);
    expect(store.load()).toBeNull();
    link.grantedScope = REQUIRED_SCOPES.join(" ");
    expect((await account.connect()).ok).toBe(true);
  });

  it("shows a cancelled sign-in as not connected and lets the Rider try again", async () => {
    const { account, link } = setup();
    link.signInError = new SpotifyError("denied");
    expect((await account.connect()).ok).toBe(false);
    expect(account.status).toBe("not-connected");
    link.signInError = null;
    expect((await account.connect()).ok).toBe(true);
  });

  it("says a missing permission is not an expired sign-in", async () => {
    const { account, link } = setup();
    await account.connect();
    const token = await account.accessToken();
    if (!token) throw new Error("expected an access token");
    link.playlistError = new SpotifyError(
      "forbidden",
      "Insufficient client scope",
    );
    const err = await link.ownPlaylists(token).catch((e: unknown) => e);
    expect(failureMessage(err)).toBe(
      "Spotify needs more permission. Connect Spotify again and accept every permission it asks for.",
    );
  });

  it("gives a blocked window and a missing client ID their own messages", () => {
    expect(failureMessage(new SpotifyError("blocked"))).toMatch(/blocked/);
    expect(failureMessage(new SpotifyError("not-configured"))).toMatch(
      /not set up/,
    );
  });
});
