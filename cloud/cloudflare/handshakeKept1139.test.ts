import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HANDSHAKE_TTL_SECONDS,
  handleHandshake,
  memoryMessageStore,
} from "../../packages/core/src/handshake.js";

const KEY = "a".repeat(64);
test("1139-S6 an offer is put, read, expires and is deleted as in core", async () => {
  let now = 0;
  const store = memoryMessageStore(() => now);
  const body = JSON.stringify({
    id: "one",
    description: { type: "offer", sdp: "v=0" },
  });
  const call = (method: string, b = "") =>
    handleHandshake(store, { method, key: KEY, slot: "offer", body: b });
  assert.equal((await call("PUT", body)).status, 204);
  assert.equal((await call("GET")).body, body);
  now += (HANDSHAKE_TTL_SECONDS + 1) * 1000;
  assert.equal((await call("GET")).status, 404);
  await call("PUT", body);
  assert.equal((await call("DELETE")).status, 204);
  assert.equal((await call("GET")).status, 404);
});
