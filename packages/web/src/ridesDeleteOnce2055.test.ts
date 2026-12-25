import {
  memoryDeviceStore,
  memoryRideFileStore,
  type RideUpload,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { retryWaitingRides, startRidesSync } from "./ridesSync.js";
import { syncRidesNow } from "./syncStatus.js";

const nav = { onLine: true };
beforeEach(() => {
  nav.onLine = true;
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("navigator", nav);
});
afterEach(() => vi.unstubAllGlobals());

const client: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

const world = (load: () => Promise<AuthClient>) => {
  const deletes: string[] = [];
  const state = { fail: false };
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    if (init?.method === "DELETE") {
      deletes.push(String(u.searchParams.get("id")));
      if (state.fail) throw new TypeError("Failed to fetch");
      return json({});
    }
    if (u.searchParams.has("since"))
      return json({ rides: [], deleted: [], cursor: 1 });
    return json({ rides: [] });
  };
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device,
    load,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 0,
    timeoutMs: 10_000,
  });
  return { deletes, state, device, sync };
};

it("2055-S1 a Ride deleted before sign-in has loaded is sent once by the first sync after", async () => {
  let resolve: (c: AuthClient) => void = () => {};
  const loading = new Promise<AuthClient>((r) => (resolve = r));
  const w = world(() => loading);
  await w.sync.delete("r1");
  expect(w.deletes).toEqual([]);
  resolve(client);
  expect(await syncRidesNow()).toEqual({ ok: true });
  expect(w.deletes).toEqual(["r1"]);
  expect(await w.device.outbox.load("rides.outbox")).toEqual([]);
});

it("2055-S2 a Ride deleted while the browser is offline is sent once when it is back", async () => {
  const w = world(async () => client);
  expect(await syncRidesNow()).toEqual({ ok: true });
  nav.onLine = false;
  w.state.fail = true;
  await w.sync.delete("r1");
  expect(w.deletes).toEqual([]);
  nav.onLine = true;
  w.state.fail = false;
  expect(await syncRidesNow()).toEqual({ ok: true });
  expect(w.deletes).toEqual(["r1"]);
  expect(await w.device.outbox.load("rides.outbox")).toEqual([]);
});

it("2055-S3 a deletion that could not reach the server waits for Try again", async () => {
  const w = world(async () => client);
  expect(await syncRidesNow()).toEqual({ ok: true });
  w.state.fail = true;
  await w.sync.delete("r1");
  await syncRidesNow();
  await syncRidesNow();
  expect(w.deletes).toEqual(["r1"]);
  w.state.fail = false;
  expect(await retryWaitingRides()).toEqual({ ok: true });
  expect(w.deletes).toEqual(["r1", "r1"]);
  expect(await w.device.outbox.load("rides.outbox")).toEqual([]);
});
