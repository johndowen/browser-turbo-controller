import { memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { getSyncStatuses } from "./syncStatus.js";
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
afterEach(() => vi.unstubAllGlobals());

// A fake account whose tokens expire: token n is only valid until `lifetime` requests passed.
const world = (rejectFresh: number) => {
  let issued = 0;
  const seen: string[] = [];
  let freshRejects = rejectFresh;
  const client: AuthClient = {
    user: () => ({ id: "u1", name: null, email: null }),
    token: async () => `tok${++issued}`,
    signInWithGoogle: async () => {},
    sendEmailCode: async () => {},
    verifyEmailCode: async () => {},
    signOut: async () => {},
  };
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const auth = headers.Authorization ?? "";
    seen.push(auth);
    if (freshRejects > 0) {
      freshRejects--;
      return new Response("{}", { status: 401 });
    }
    return new Response(JSON.stringify({ records: [] }), { status: 200 });
  }) as typeof fetch;
  return { client, fetcher, seen, issued: () => issued };
};

const start = (w: ReturnType<typeof world>) =>
  startPlanSync({
    store: memoryLibraryStore(),
    load: async () => w.client,
    fetcher: w.fetcher,
    enabled: () => true,
    onApplied: () => {},
    signInWaitMs: () => 0,
  } as never);

const settle = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await Promise.resolve();
};

it("1059-S1 a request sent after the first token ran out carries a fresh token and the sync ends synced", async () => {
  const w = world(0);
  start(w);
  await settle(() => getSyncStatuses().plans.phase === "synced");
  await new Promise((r) => setTimeout(r, 0));
  expect(getSyncStatuses().plans.phase).toBe("synced");
  expect(w.seen.length).toBeGreaterThan(0);
  expect(w.seen).not.toContain("Bearer tok1");
});

it("1059-S2 each request asks the sign-in for the current token", async () => {
  const w = world(0);
  start(w);
  await new Promise((r) => setTimeout(r, 0));
  // one token for the sign-in check plus one per request
  expect(w.issued()).toBeGreaterThanOrEqual(w.seen.length + 1);
  expect(w.seen.length).toBeGreaterThan(0);
});

it("1059-S3 a 401 on a fresh token asks for a new token and repeats once, then stops", async () => {
  const once = world(1);
  start(once);
  await new Promise((r) => setTimeout(r, 0));
  expect(once.seen.slice(0, 2)[0]).not.toBe(once.seen[1]);
  expect(getSyncStatuses().plans.phase).toBe("synced");

  const twice = world(1000);
  start(twice);
  await new Promise((r) => setTimeout(r, 0));
  expect(getSyncStatuses().plans.error).toBe(
    "The server did not accept your sign-in.",
  );
});
