import { describe, expect, it } from "vitest";
import {
  HANDSHAKE_MAX_CHARACTERS,
  HANDSHAKE_TTL_SECONDS,
  handleHandshake,
  memoryMessageStore,
} from "./handshake.js";

const KEY = "a".repeat(64);
const offer = (id = "one", sdp = "v=0") =>
  JSON.stringify({ id, description: { type: "offer", sdp } });

function setup() {
  let now = 0;
  const store = memoryMessageStore(() => now);
  const call = (
    method: string,
    slot: string | null = "offer",
    body = "",
    key: string | null = KEY,
  ) => handleHandshake(store, { method, key, slot, body });
  return {
    call,
    advance: (seconds: number) => {
      now += seconds * 1000;
    },
  };
}

describe("the handshake", () => {
  it("hands a stored offer to whoever holds the pairing key", async () => {
    const { call } = setup();
    expect((await call("PUT", "offer", offer())).status).toBe(204);
    const got = await call("GET", "offer");
    expect(got.status).toBe(200);
    expect(JSON.parse(got.body)).toEqual({
      id: "one",
      description: { type: "offer", sdp: "v=0" },
    });
  });

  it("keeps different pairing keys apart", async () => {
    const { call } = setup();
    await call("PUT", "offer", offer());
    expect((await call("GET", "offer", "", "b".repeat(64))).status).toBe(204);
  });

  it("expires a message after about 60 seconds", async () => {
    const { call, advance } = setup();
    await call("PUT", "offer", offer());
    advance(HANDSHAKE_TTL_SECONDS - 1);
    expect((await call("GET", "offer")).status).toBe(200);
    advance(2);
    expect((await call("GET", "offer")).status).toBe(204);
  });

  it("answers 204 for a missing entry so the client retries", async () => {
    const { call } = setup();
    expect((await call("GET", "answer")).status).toBe(204);
  });

  it("1600-S1 an empty store answers 204 with an empty body", async () => {
    const { call } = setup();
    const got = await call("GET", "answer");
    expect(got.status).toBe(204);
    expect(got.body).toBe("");
  });

  it("1600-S2 another key's empty slot answers 204", async () => {
    const { call } = setup();
    await call("PUT", "offer", offer());
    expect((await call("GET", "offer", "", "c".repeat(64))).status).toBe(204);
  });

  it("1600-S3 a deleted offer answers 204", async () => {
    const { call } = setup();
    await call("PUT", "offer", offer());
    await call("DELETE", "offer");
    expect((await call("GET", "offer")).status).toBe(204);
  });

  it("deletes an entry", async () => {
    const { call } = setup();
    await call("PUT", "offer", offer());
    expect((await call("DELETE", "offer")).status).toBe(204);
    expect((await call("GET", "offer")).status).toBe(204);
  });

  it("refuses a body over the size limit", async () => {
    const { call } = setup();
    const big = offer("one", "x".repeat(HANDSHAKE_MAX_CHARACTERS));
    expect((await call("PUT", "offer", big)).status).toBe(413);
  });

  it("accepts nothing but connection details for the slot", async () => {
    const { call } = setup();
    for (const body of [
      "not json",
      "[]",
      JSON.stringify({ id: "one" }),
      JSON.stringify({
        id: "bad id!",
        description: { type: "offer", sdp: "v" },
      }),
      JSON.stringify({ id: "one", description: { type: "answer", sdp: "v" } }),
      JSON.stringify({ id: "one", description: { type: "offer", sdp: "" } }),
    ]) {
      expect((await call("PUT", "offer", body)).status).toBe(400);
    }
    expect((await call("GET", "offer")).status).toBe(204);
  });

  it("drops fields other than connection details", async () => {
    const { call } = setup();
    await call(
      "PUT",
      "offer",
      JSON.stringify({
        id: "one",
        extra: "x",
        description: { type: "offer", sdp: "v", more: 1 },
      }),
    );
    expect(JSON.parse((await call("GET", "offer")).body)).toEqual({
      id: "one",
      description: { type: "offer", sdp: "v" },
    });
  });

  it("refuses a bad key, a bad slot and other methods", async () => {
    const { call } = setup();
    expect((await call("GET", "offer", "", "short")).status).toBe(400);
    expect((await call("GET", "offer", "", null)).status).toBe(400);
    expect((await call("GET", "other")).status).toBe(400);
    expect((await call("GET", null)).status).toBe(400);
    expect((await call("POST", "offer", offer())).status).toBe(405);
  });
});
