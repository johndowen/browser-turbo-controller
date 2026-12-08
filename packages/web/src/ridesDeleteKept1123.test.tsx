import {
  memoryDeviceStore,
  memoryRideFileStore,
  type RideUpload,
} from "@turbo/core";
import { expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

it("1123-S2 deleting a Ride sends the delete to the account and clears the device file", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  const deletes: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    if (init?.method === "DELETE")
      deletes.push(String(u.searchParams.get("id")));
    return json({ ok: true, rides: [] });
  };
  const auth: AuthClient = {
    user: () => ({ id: "u1", name: null, email: null }),
    token: async () => "tok",
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
  };
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await sync.delete("ride-x");
  expect([...new Set(deletes)]).toEqual(["ride-x"]);
  expect(await store.ids()).toEqual([]);
  expect(data.has("turbo.deletedRides")).toBe(false);
  vi.unstubAllGlobals();
});
