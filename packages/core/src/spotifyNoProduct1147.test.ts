import { expect, it } from "vitest";
import {
  failureMessage,
  fakeSpotifyLink,
  memoryTokenStore,
  PREMIUM_MESSAGE,
  SpotifyAccount,
  SpotifyError,
} from "./index.js";

function setup() {
  const link = fakeSpotifyLink(() => 1_000_000);
  const store = memoryTokenStore();
  const account = new SpotifyAccount(link, store, () => 1_000_000);
  return { link, store, account };
}

it("1147-S1 connects when Spotify answers without a product", async () => {
  const { link, store, account } = setup();
  link.plan = undefined;
  expect(await account.connect()).toEqual({ ok: true, status: "connected" });
  expect(account.status).toBe("connected");
  expect(store.load()).not.toBeNull();
});

it("1147-S2 shows the Premium message when playback is refused after a no-product connect", async () => {
  const { link, account } = setup();
  link.plan = undefined;
  await account.connect();
  expect(account.status).toBe("connected");
  expect(failureMessage(new SpotifyError("premium"))).toBe(PREMIUM_MESSAGE);
});

it("1147-S4 reports the status and product of a refusal with no personal data", async () => {
  const { link, account } = setup();
  const seen: unknown[] = [];
  account.onConnectRefusal((d) => seen.push(d));
  link.plan = "free";
  await account.connect();
  expect(seen).toEqual([
    { status: 200, productPresent: true, product: "free" },
  ]);
  expect(JSON.stringify(seen)).not.toMatch(/access|refresh/);
});

it("1147-S4 reports a refused status without a product and stops after unsubscribe", async () => {
  const { link, account } = setup();
  const seen: unknown[] = [];
  const off = account.onConnectRefusal((d) => seen.push(d));
  link.signInError = new SpotifyError("rejected", "rejected", 401);
  await account.connect();
  expect(seen).toEqual([{ status: 401, productPresent: false }]);
  off();
  await account.connect();
  expect(seen).toHaveLength(1);
});
