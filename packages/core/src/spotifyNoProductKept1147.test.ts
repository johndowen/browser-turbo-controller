import { expect, it } from "vitest";
import {
  fakeSpotifyLink,
  memoryTokenStore,
  PREMIUM_MESSAGE,
  SpotifyAccount,
} from "./index.js";

it("1147-S3 tells a Rider whose product is free plainly and keeps no sign-in", async () => {
  const link = fakeSpotifyLink(() => 1_000_000);
  const store = memoryTokenStore();
  const account = new SpotifyAccount(link, store, () => 1_000_000);
  link.plan = "free";
  expect(await account.connect()).toEqual({
    ok: false,
    message: PREMIUM_MESSAGE,
  });
  expect(store.load()).toBeNull();
});
