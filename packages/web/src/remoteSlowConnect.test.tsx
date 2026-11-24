import type { ConnectionDetails, LinkState } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteStatus } from "./RemotePage.js";
import {
  CONNECT_GIVE_UP_MS,
  type Handshake,
  webrtcLink,
} from "./webrtcLink.js";

class FakeChannel {
  readyState = "connecting";
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(fn);
  }
  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.get(type)?.delete(fn);
  }
  send() {}
  open() {
    this.readyState = "open";
    for (const fn of [...(this.listeners.get("open") ?? [])]) fn({});
  }
}

function fakePeer(channel: FakeChannel) {
  const peer = {
    iceGatheringState: "complete",
    connectionState: "new",
    localDescription: { type: "x", sdp: "sdp" },
    closed: false,
    createDataChannel: () => channel,
    createOffer: async () => ({ type: "offer", sdp: "sdp" }),
    createAnswer: async () => ({ type: "answer", sdp: "sdp" }),
    setLocalDescription: async () => {},
    setRemoteDescription: async () => {},
    addEventListener(type: string, fn: (e: unknown) => void) {
      if (type === "datachannel") queueMicrotask(() => fn({ channel }));
    },
    removeEventListener() {},
    close() {
      peer.closed = true;
    },
  };
  return peer;
}

const isPeer = (value: object): value is RTCPeerConnection =>
  "createDataChannel" in value;

function setup(role: "host" | "remote") {
  const channel = new FakeChannel();
  const offer: ConnectionDetails = {
    id: "o1",
    description: { type: "offer", sdp: "sdp" },
  };
  const answer: ConnectionDetails = {
    id: "o1",
    description: { type: "answer", sdp: "sdp" },
  };
  const handshake: Handshake = {
    get: async (slot) => (slot === "offer" ? offer : answer),
    put: async () => true,
    remove: async () => {},
  };
  const peer = fakePeer(channel);
  const link = webrtcLink(role, handshake, {
    createPeer: () => {
      if (!isPeer(peer)) throw new Error("fake peer");
      return peer;
    },
    newId: () => "o1",
    sleep: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
  });
  const seen: LinkState[] = [];
  link.onState((s) => seen.push(s));
  return { link, channel, seen, peer };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", {
    addEventListener() {},
    removeEventListener() {},
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a slow connect", () => {
  for (const role of ["remote", "host"] as const) {
    it(`first pairing: a late connection on the ${role} shows connected, never unreachable`, async () => {
      const { link, channel, seen } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(link.state()).toBe("connecting");
      channel.open();
      await vi.advanceTimersByTimeAsync(10);
      expect(link.state()).toBe("connected");
      expect(seen).not.toContain("unreachable");
      link.close();
    });

    it(`re-pair during a Ride: the ${role} stays connecting past 15 seconds and connects late`, async () => {
      const { link, channel, seen } = setup(role);
      link.connect();
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(CONNECT_GIVE_UP_MS - 10_000);
      expect(link.state()).toBe("connecting");
      channel.open();
      await vi.advanceTimersByTimeAsync(10);
      expect(link.state()).toBe("connected");
      expect(seen).not.toContain("unreachable");
      link.close();
    });
  }

  it("a connection that really fails is reported unreachable by the Remote", async () => {
    const { link, peer } = setup("remote");
    link.connect();
    await vi.advanceTimersByTimeAsync(CONNECT_GIVE_UP_MS * 2 + 10);
    expect(link.state()).toBe("unreachable");
    expect(peer.closed).toBe(true);
    link.close();
  });
});

describe("Remote status", () => {
  const html = (
    view: Parameters<typeof RemoteStatus>[0]["view"],
    slow: boolean,
  ) =>
    renderToStaticMarkup(
      <RemoteStatus view={view} slow={slow} onRetry={() => {}} />,
    );

  it("says still connecting while pairing is slow, not a timeout", () => {
    const out = html("connecting", true);
    expect(out).toContain("Still connecting");
    expect(out).not.toMatch(/timed out|Can.t reach/);
  });

  it("offers one Try again button when the connection really fails", () => {
    const out = html("unreachable", false);
    expect(out).toContain("Can&#x27;t reach your computer");
    expect(out.match(/Try again/g)).toHaveLength(1);
  });

  it("shows no retry while connecting or connected", () => {
    expect(html("connecting", false)).not.toContain("Try again");
    expect(html("connected", false)).not.toContain("Try again");
  });
});
