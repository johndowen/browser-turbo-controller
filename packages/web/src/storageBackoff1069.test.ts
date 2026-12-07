import { memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { getSyncStatuses, syncNow } from "./syncStatus.js";
import { startPlanSync } from "./workoutSync.js";

const browser = () => {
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
};
beforeEach(browser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const client: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const LONG = 5000;
const world = (answers: Response[]) => {
  const queue = [...answers];
  let requests = 0;
  const waits: { ms: number; run: () => void }[] = [];
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(
    (fn: () => void, ms?: number) => {
      if ((ms ?? 0) > LONG) {
        waits.push({ ms: ms ?? 0, run: fn });
        return real(() => undefined, 0);
      }
      return real(fn, ms);
    },
  );
  const fetcher: typeof fetch = async () => {
    requests++;
    return (
      queue.shift() ??
      new Response(JSON.stringify({ records: [] }), { status: 200 })
    );
  };
  startPlanSync({
    store: memoryLibraryStore(),
    load: async () => client,
    fetcher,
    enabled: () => true,
    onApplied: () => {},
    signInWaitMs: () => 0,
    timeoutMs: LONG,
  });
  return { waits, requests: () => requests };
};
const busy = () =>
  new Response(JSON.stringify({ error: "storage-unavailable" }), {
    status: 503,
  });
const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++)
    await new Promise((r) => setTimeout(r, 0));
};

it("1069-S2 each failure answered 503 or 429 doubles the wait from 30 seconds up to 30 minutes, and a success resets it", async () => {
  const answers = [
    ...Array.from({ length: 8 }, busy),
    new Response("{}", { status: 429 }),
  ];
  const w = world(answers);
  const seen: number[] = [];
  for (let i = 0; i < 9; i++) {
    await until(() => w.waits.length > i);
    seen.push(w.waits[i]?.ms ?? -1);
    w.waits[i]?.run();
  }
  expect(seen).toEqual([
    30_000, 60_000, 120_000, 240_000, 480_000, 960_000, 1_800_000, 1_800_000,
    1_800_000,
  ]);
  await until(() => getSyncStatuses().plans.phase === "synced");
  expect(getSyncStatuses().plans.phase).toBe("synced");
});

it("1069-S3 a sync answered storage-unavailable says the account storage is unavailable", async () => {
  world([busy()]);
  await until(() => getSyncStatuses().plans.phase === "failed");
  expect(getSyncStatuses().plans.error).toBe(
    "Your account storage is unavailable. New Rides stay on this device and will upload later.",
  );
});

it("1069-S4 pressing Sync while waiting after a 503 tries once at once and keeps the doubled wait", async () => {
  const w = world([busy(), busy(), busy()]);
  await until(() => w.waits.length >= 1);
  w.waits[0]?.run();
  await until(() => w.waits.length >= 2);
  expect(w.waits.map((x) => x.ms)).toEqual([30_000, 60_000]);
  const before = w.requests();
  syncNow();
  await until(() => w.waits.length >= 3);
  expect(w.requests()).toBe(before + 1);
  expect(w.waits[2]?.ms).toBe(120_000);
});
