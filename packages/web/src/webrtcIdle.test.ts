import type { ConnectionDetails } from "@turbo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Handshake, IDLE_GIVE_UP_MS, webrtcLink } from "./webrtcLink.js";

const peer = () => ({
  iceGatheringState: "complete",
  connectionState: "new",
  localDescription: { type: "x", sdp: "sdp" },
  createDataChannel: () => ({
    addEventListener() {},
    removeEventListener() {},
    readyState: "connecting",
  }),
  createOffer: async () => ({ type: "offer", sdp: "sdp" }),
  setLocalDescription: async () => {},
  addEventListener() {},
  removeEventListener() {},
  close() {},
});

const isPeer = (value: object): value is RTCPeerConnection =>
  "createDataChannel" in value;

function setup(role: "host" | "remote") {
  const counts = { requests: 0 };
  const handshake: Handshake = {
    get: async () => {
      counts.requests++;
      return null;
    },
    put: async () => {
      counts.requests++;
      return true;
    },
    remove: async () => {
      counts.requests++;
    },
  };
  let hidden = false;
  const listeners = new Set<() => void>();
  const link = webrtcLink(role, handshake, {
    createPeer: () => {
      const made = peer();
      if (!isPeer(made)) throw new Error("fake peer");
      return made;
    },
    newId: () => "o1",
    sleep: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
    visibility: {
      visible: () => !hidden,
      onChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  });
  const setHidden = (next: boolean) => {
    hidden = next;
    for (const listener of [...listeners]) listener();
  };
  return { link, counts, setHidden };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("an idle handshake", () => {
  for (const role of ["host", "remote"] as const) {
    it(`the ${role} makes a bounded number of requests over a day and then rests`, async () => {
      const { link, counts } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
      expect(counts.requests).toBeLessThan(250);
      expect(link.state()).toBe("idle");
      link.close();
    });

    it(`the ${role} makes no requests while the page is hidden and resumes when visible`, async () => {
      const { link, counts, setHidden } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(5000);
      setHidden(true);
      await vi.advanceTimersByTimeAsync(10);
      const before = counts.requests;
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(counts.requests).toBe(before);
      setHidden(false);
      await vi.advanceTimersByTimeAsync(5000);
      expect(counts.requests).toBeGreaterThan(before);
      expect(link.state()).not.toBe("idle");
      link.close();
    });

    it(`the ${role} starts again when connect is called after giving up`, async () => {
      const { link, counts } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(IDLE_GIVE_UP_MS + 60_000);
      expect(link.state()).toBe("idle");
      const before = counts.requests;
      link.connect();
      await vi.advanceTimersByTimeAsync(5000);
      expect(counts.requests).toBeGreaterThan(before);
      link.close();
    });

    it(`the ${role} still polls every 2 seconds at first so a pairing connects promptly`, async () => {
      const { link, counts } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(counts.requests).toBeGreaterThanOrEqual(9);
      link.close();
    });
  }
});

describe("the handshake round trip", () => {
  it("an offer written by one side is read by the other through the store", async () => {
    const { handleHandshake } = await import("@turbo/core");
    const data = new Map<string, string>();
    const store = {
      put: async (k: string, v: string) => void data.set(k, v),
      get: async (k: string) => data.get(k) ?? null,
      delete: async (k: string) => void data.delete(k),
    };
    const key = "a".repeat(64);
    const details: ConnectionDetails = {
      id: "o1",
      description: { type: "offer", sdp: "sdp" },
    };
    const call = (method: string, body = "") =>
      handleHandshake(store, { method, key, slot: "offer", body });
    expect((await call("PUT", JSON.stringify(details))).status).toBe(204);
    const read = await call("GET");
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body)).toEqual(details);
  });
});
