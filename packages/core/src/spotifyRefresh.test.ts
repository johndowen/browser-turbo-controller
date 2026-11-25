import { describe, expect, it } from "vitest";
import {
  fakeSpotifyLink,
  memoryTokenStore,
  REQUIRED_SCOPES,
  SpotifyAccount,
} from "./index.js";

describe("SpotifyAccount.refresh", () => {
  it("follows tokens a sync wrote or removed after it was created", () => {
    const store = memoryTokenStore();
    const account = new SpotifyAccount(fakeSpotifyLink(), store);
    expect(account.connected).toBe(false);
    store.save({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: 1,
      scope: REQUIRED_SCOPES.join(" "),
    });
    account.refresh();
    expect(account.connected).toBe(true);
    store.clear();
    account.refresh();
    expect(account.connected).toBe(false);
  });

  it("treats tokens a sync wrote with fewer permissions than needed as not connected and needing consent", () => {
    const store = memoryTokenStore();
    const account = new SpotifyAccount(fakeSpotifyLink(), store);
    store.save({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: 1,
      scope: "",
    });
    account.refresh();
    expect(account.connected).toBe(false);
    expect(account.needsConsent).toBe(true);
  });
});
