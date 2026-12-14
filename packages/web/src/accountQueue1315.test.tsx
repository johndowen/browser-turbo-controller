import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

beforeEach(() => {
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const finish = (store: RideFileStore, id: string) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const sharedAuth = () => {
  let who = "A";
  const auth: AuthClient = {
    user: () => (who ? { id: who, name: null, email: null } : null),
    token: async () => (who ? `tok-${who}` : ""),
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
  };
  return {
    auth,
    as: (id: string) => {
      who = id;
    },
  };
};

const server = () => {
  let up = false;
  const puts: { token: string; id: string }[] = [];
  const reads: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const token = new Headers(init?.headers).get("Authorization") ?? "";
    if (init?.method === "PUT") {
      puts.push({ token, id: JSON.parse(String(init.body)).id });
      return up
        ? new Response(JSON.stringify({ version: 1 }))
        : new Response("{}", { status: 503 });
    }
    reads.push(`${token} ${String(url)}`);
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 0 }));
  };
  return {
    fetcher,
    puts,
    reads,
    accept: () => {
      up = true;
    },
  };
};

const settle = () => vi.advanceTimersByTimeAsync(400_000);

it("1315-S1 a Ride queued for A is never uploaded with B's sign-in and uploads when A signs in again", async () => {
  const { auth, as } = sharedAuth();
  const api = server();
  const store = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  finish(store, "a-ride");
  const sync = startRidesSync({
    store,
    device,
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    account: () => "A",
  });
  await settle();
  const lines = await store.read("a-ride");
  expect((await device.outbox.load("rides.uploads")).map((e) => e.id)).toEqual([
    "a-ride",
  ]);
  as("B");
  api.accept();
  sync.trigger(true);
  await settle();
  sync.trigger();
  await settle();
  expect(api.puts.filter((p) => p.token.includes("tok-B"))).toEqual([]);
  expect(api.reads.filter((r) => r.includes("tok-B"))).toEqual([]);
  expect((await device.outbox.load("rides.uploads")).map((e) => e.id)).toEqual([
    "a-ride",
  ]);
  expect(await store.read("a-ride")).toEqual(lines);
  as("A");
  sync.trigger(true);
  await settle();
  expect(api.puts.at(-1)).toEqual({ token: "Bearer tok-A", id: "a-ride" });
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
});
