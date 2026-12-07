import { type Link, memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { createRemoteHost } from "./remoteHost.js";
import {
  hostConfirmed,
  hostPairing,
  newSecret,
  type PairingStorage,
} from "./remotePairing.js";
import { startPlanSync } from "./workoutSync.js";

type Handler = () => void;
const listeners = new Map<string, Handler[]>();
const fire = (name: string) => {
  for (const h of listeners.get(name) ?? []) h();
};
const on = (_n: string, h: Handler) => {
  listeners.set(_n, [...(listeners.get(_n) ?? []), h]);
};
beforeEach(() => {
  listeners.clear();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
  });
  vi.stubGlobal("window", { addEventListener: on });
});
afterEach(() => vi.unstubAllGlobals());

const client: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "t",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};
const flush = async () => {
  for (let i = 0; i < 100; i++) await Promise.resolve();
};
const setup = () => {
  let clock = 1_000_000;
  let calls = 0;
  const trigger = startPlanSync({
    store: memoryLibraryStore(),
    load: async () => client,
    fetcher: async () => {
      calls++;
      return new Response(JSON.stringify({ records: [] }), { status: 200 });
    },
    enabled: () => true,
    onApplied: () => {},
    signInWaitMs: () => 0,
    now: () => clock,
  });
  return {
    trigger,
    calls: () => calls,
    advance: (ms: number) => {
      clock += ms;
    },
  };
};

it("1070-S1 focus and visibility skip a kind synced under 5 minutes ago, and sync after 5 minutes", async () => {
  const w = setup();
  await flush();
  const first = w.calls();
  expect(first).toBeGreaterThan(0);
  w.advance(299_000);
  fire("focus");
  fire("visibilitychange");
  await flush();
  expect(w.calls()).toBe(first);
  w.advance(2_000);
  fire("focus");
  await flush();
  expect(w.calls()).toBeGreaterThan(first);
});

it("1070-S2 the page load, a change, the Sync button and the online event each sync at once", async () => {
  const w = setup();
  await flush();
  const afterLoad = w.calls();
  expect(afterLoad).toBeGreaterThan(0);
  fire("focus");
  await flush();
  expect(w.calls()).toBe(afterLoad);
  w.trigger.trigger();
  await flush();
  const afterPress = w.calls();
  expect(afterPress).toBeGreaterThan(afterLoad);
  w.advance(1_000);
  fire("online");
  await flush();
  expect(w.calls()).toBeGreaterThan(afterPress);
});

const memoryStorage = (): PairingStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

it("1070-S3 a paired host off Devices and Ride makes no handshake link, and does on Devices", () => {
  const storage = memoryStorage();
  const pairing = hostPairing(() => storage);
  const secret = newSecret();
  pairing.write(secret);
  const made: string[] = [];
  const host = createRemoteHost({
    pairing,
    confirmed: hostConfirmed(() => storage),
    makeLink(secret) {
      made.push(secret);
      const link: Link = {
        connect: () => {},
        close: () => {},
        send: () => {},
        state: () => "waiting",
        onState: () => () => {},
        onMessage: () => () => {},
      };
      return link;
    },
  });
  host.needed(false);
  host.start();
  expect(made).toEqual([]);
  host.needed(true);
  expect(made).toEqual([secret]);
});
