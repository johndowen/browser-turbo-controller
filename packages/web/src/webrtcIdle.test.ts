import { type ConnectionDetails, handleHandshake } from "@turbo/core";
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

    it(`the ${role} still polls promptly at first so a pairing connects quickly`, async () => {
      const { link, counts } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(counts.requests).toBeGreaterThanOrEqual(4);
      link.close();
    });
  }
});

describe("the handshake round trip", () => {
  it("an offer written by one side is read by the other through the store", async () => {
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

describe("1601 handshake poll schedule", () => {
  const gets = (role: "host" | "remote") => {
    const calls: string[] = [];
    const handshake: Handshake = {
      get: async (slot) => {
        calls.push(slot);
        return null;
      },
      put: async () => true,
      remove: async () => {},
    };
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
      visibility: { visible: () => true, onChange: () => () => {} },
    });
    return {
      link,
      calls,
      count: (slot: string) => calls.filter((c) => c === slot).length,
    };
  };

  it("1601-S1 the remote polls after 1, 2, 4, 8, 16 s", async () => {
    const { link, count } = gets("remote");
    link.connect();
    const seen: number[] = [];
    let at = 0;
    for (const t of [1500, 3500, 7500, 15_500, 31_500]) {
      await vi.advanceTimersByTimeAsync(t - at);
      at = t;
      seen.push(count("offer"));
    }
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    link.close();
  });

  it("1601-S2 the remote then polls every 30 s", async () => {
    const { link, count } = gets("remote");
    link.connect();
    await vi.advanceTimersByTimeAsync(31_500);
    const before = count("offer");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(count("offer") - before).toBe(4);
    link.close();
  });

  it("1601-S3 the host polls for the answer on the same schedule", async () => {
    const { link, count } = gets("host");
    link.connect();
    const seen: number[] = [];
    let at = 0;
    for (const t of [1500, 7500, 15_500]) {
      await vi.advanceTimersByTimeAsync(t - at);
      at = t;
      seen.push(count("answer"));
    }
    expect(seen).toEqual([1, 3, 4]);
    link.close();
  });

  for (const role of ["host", "remote"] as const) {
    it(`1601-S4 the ${role} gives up after 5 minutes and then makes no calls`, async () => {
      const { link, calls } = gets(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(302_000);
      expect(link.state()).toBe("idle");
      const before = calls.length;
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(calls.length).toBe(before);
    });
  }
});
