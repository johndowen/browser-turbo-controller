import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import {
  handleSettings,
  type SettingsDb,
  type StoredSetting,
} from "./settings.js";
import { tokenCrypto } from "./tokenCrypto.js";

const k = () => randomBytes(32).toString("base64");
const k1 = k();
const k2 = k();
const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const rows = new Map<string, StoredSetting>();
const db: SettingsDb = {
  allSettings: async (u) =>
    Object.fromEntries(
      [...rows]
        .filter(([key]) => key.startsWith(`${u}/`))
        .map(([key, v]) => [key.slice(u.length + 1), v]),
    ),
  putSetting: async (u, key, s) => void rows.set(`${u}/${key}`, s),
};
const call = (
  token: string,
  method: string,
  body: unknown,
  crypto = tokenCrypto(`1:${k1}`),
) =>
  handleSettings(
    { method, authorization: `Bearer ${token}`, body, now: 1000 },
    { auth, db, crypto },
  );
const TOKENS = { accessToken: "SECRET-ACCESS", refreshToken: "SECRET-REFRESH" };

test("a stored token is encrypted and no token appears in the clear", async () => {
  rows.clear();
  await call("a", "PUT", { key: "spotifyTokens", value: TOKENS, at: 5 });
  const stored = JSON.stringify([...rows.values()]);
  assert.ok(!stored.includes("SECRET-ACCESS"));
  assert.ok(!stored.includes("SECRET-REFRESH"));
  assert.match(stored, /v1\./);
});

test("the Rider gets the token back, another account never does", async () => {
  rows.clear();
  await call("a", "PUT", { key: "spotifyTokens", value: TOKENS, at: 5 });
  const mine = await call("a", "GET", null);
  assert.deepEqual(
    (mine.body as { settings: Record<string, StoredSetting> }).settings
      .spotifyTokens?.value,
    TOKENS,
  );
  const theirs = await call("b", "GET", null);
  assert.ok(!JSON.stringify(theirs.body).includes("SECRET"));
});

test("tokens encrypted with the previous key version still decrypt, and are re-encrypted", async () => {
  rows.clear();
  await call("a", "PUT", { key: "appleMusicToken", value: "MUT-1", at: 5 });
  const rotated = tokenCrypto(`1:${k1},2:${k2}`);
  const got = await call("a", "GET", null, rotated);
  assert.equal(
    (got.body as { settings: Record<string, StoredSetting> }).settings
      .appleMusicToken?.value,
    "MUT-1",
  );
  assert.match(String(rows.get("u1/appleMusicToken")?.value), /^v2\./);
  const retired = tokenCrypto(`2:${k2}`);
  const after = await call("a", "GET", null, retired);
  assert.equal(
    (after.body as { settings: Record<string, StoredSetting> }).settings
      .appleMusicToken?.value,
    "MUT-1",
  );
});

test("disconnecting leaves no token behind", async () => {
  rows.clear();
  await call("a", "PUT", { key: "spotifyTokens", value: TOKENS, at: 5 });
  await call("a", "PUT", { key: "spotifyTokens", value: null, at: 6 });
  assert.equal(rows.get("u1/spotifyTokens")?.value, null);
});

test("without a key in the environment a token is refused, not stored in the clear", async () => {
  rows.clear();
  const r = await handleSettings(
    {
      method: "PUT",
      authorization: "Bearer a",
      body: { key: "spotifyTokens", value: TOKENS, at: 5 },
      now: 1000,
    },
    { auth, db },
  );
  assert.equal(r.status, 503);
  assert.equal(rows.size, 0);
});

test("a key is not accepted unless it is 32 bytes", () => {
  assert.throws(() => tokenCrypto("1:abc"));
});
