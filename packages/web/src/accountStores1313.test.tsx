import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  answerDbName,
  answerPersister,
  persistedAnswers,
  readAnswer,
} from "./accountCache.js";
import { accountAnnouncer } from "./accountIdentity.js";
import type { OpenStores as Stores } from "./accountStores.js";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage.js";

const mod = await import("./accountStores.js").catch(() => undefined);

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const reload = vi.fn();
const calls: { token: string | null; body: string }[] = [];
let who = "A";

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", memory());
  vi.stubGlobal("document", {
    addEventListener() {},
    visibilityState: "visible",
  });
  vi.stubGlobal("window", { location: { reload }, addEventListener() {} });
  calls.length = 0;
  who = "A";
});
afterEach(() => vi.unstubAllGlobals());

const WORKOUT = { id: "w1", name: "W", text: "t" };
const PLAN = { date: "2026-12-14", name: "W", text: "t", load: null };

function start(initial?: string | null) {
  const queryClient = new QueryClient();
  const waiting: ((s: Stores) => void)[] = [];
  const opened: Stores[] = [];
  const next = () =>
    new Promise<Stores>((resolve) => {
      const done = opened.shift();
      if (done) resolve(done);
      else waiting.push(resolve);
    });
  const fetcher: typeof fetch = async (_input, init) => {
    calls.push({
      token: new Headers(init?.headers).get("Authorization"),
      body: String(init?.body ?? ""),
    });
    throw new Error("offline");
  };
  const stop = mod?.manageAccountStores({
    queryClient,
    ...(initial === undefined ? {} : { initial }),
    onError: (e) => {
      throw e;
    },
    onWriteError: () => undefined,
    onApplied: () => undefined,
    onLibraryApplied: () => undefined,
    onOpen: (s) => {
      const w = waiting.shift();
      if (w) w(s);
      else opened.push(s);
    },
    sync: {
      fetcher,
      enabled: () => true,
      signInWaitMs: () => 3_600_000,
      load: async () => ({
        user: () => ({ id: who, name: who, email: null }),
        token: async () => `token-${who}`,
        signInWithGoogle: async () => undefined,
        sendEmailCode: async () => undefined,
        verifyEmailCode: async () => undefined,
        signOut: async () => undefined,
      }),
    },
  });
  return { queryClient, next, stop };
}

async function fillA(s: Stores, queryClient: QueryClient) {
  await s.library.putWorkout(WORKOUT);
  await s.library.putPlan(PLAN);
  await s.library.putProfile({ ftp: 250 });
  const f = s.rideFiles.file("rideA");
  for (const l of ["a1", "a2", "a3"]) f.append(l);
  await s.device.outbox.save("rides.uploads", [
    { id: "rideA", failures: 0, lastTriedAt: 1 },
  ]);
  queryClient.setQueryData(["workouts"], ["A-answer"]);
  await answerPersister(answerDbName("A")).persistClient(
    persistedAnswers(queryClient),
  );
}

async function expectEmptyOfA(s: Stores, queryClient: QueryClient) {
  expect(await s.library.listWorkouts()).toEqual([]);
  expect(await s.library.listPlans()).toEqual([]);
  expect(await s.library.getProfile()).toBeNull();
  expect(await s.rideFiles.ids()).toEqual([]);
  expect(await s.device.outbox.load("rides.uploads")).toEqual([]);
  expect(queryClient.getQueryData(["workouts"])).toBeUndefined();
  expect(await readAnswer(answerDbName("B"), ["workouts"])).toBeUndefined();
}

it("1313-S1 B's stores and answers hold none of A's and nothing of A's is sent", async () => {
  expect(mod?.manageAccountStores).toBeTypeOf("function");
  const announce = accountAnnouncer(null);
  announce("A");
  const { queryClient, next, stop } = start();
  const a = await next();
  await fillA(a, queryClient);
  who = "B";
  const before = calls.length;
  announce("B");
  const b = await next();
  await expectEmptyOfA(b, queryClient);
  await new Promise((r) => setTimeout(r, 0));
  expect(
    calls
      .slice(before)
      .filter((c) => c.token?.includes("token-A") || c.body.includes("a1")),
  ).toEqual([]);
  expect(await (await indexedDbLibraryStore()).listWorkouts()).toEqual([]);
  expect(reload).not.toHaveBeenCalled();
  stop?.();
});

it("1313-S2 A's data is back after B signs out and A signs in again", async () => {
  expect(mod?.manageAccountStores).toBeTypeOf("function");
  const announce = accountAnnouncer(null);
  announce("A");
  const { queryClient, next, stop } = start();
  const a = await next();
  await fillA(a, queryClient);
  announce("B");
  const b = await next();
  await b.library.putWorkout({ id: "wb", name: "B", text: "b" });
  b.rideFiles.file("rideB").append("b1");
  announce(null);
  await next();
  who = "A";
  announce("A");
  const again = await next();
  expect((await again.library.listWorkouts()).map((w) => w.id)).toEqual(["w1"]);
  expect(await again.library.listPlans()).toEqual([PLAN]);
  expect(await again.library.getProfile()).toEqual({ ftp: 250 });
  expect(await again.rideFiles.ids()).toEqual(["rideA"]);
  expect(await again.rideFiles.read("rideA")).toEqual(["a1", "a2", "a3"]);
  expect(await again.device.outbox.load("rides.uploads")).toHaveLength(1);
  expect(queryClient.getQueryData(["workouts"])).toEqual(["A-answer"]);
  expect(reload).not.toHaveBeenCalled();
  stop?.();
});

it("1313-S3 the app opens A's area offline with the data from before accounts", async () => {
  expect(mod?.manageAccountStores).toBeTypeOf("function");
  const old = await indexedDbLibraryStore();
  await old.putWorkout(WORKOUT);
  await old.putProfile({ ftp: 180 });
  (await indexedDbRideFileStore(() => undefined)).file("old1").append("o1");
  localStorage.setItem("account-id", "C");
  vi.stubGlobal("navigator", { onLine: false });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  const { next, stop } = start();
  const a = await next();
  expect((await a.library.listWorkouts()).map((w) => w.id)).toEqual(["w1"]);
  expect(await a.library.getProfile()).toEqual({ ftp: 180 });
  expect(await a.rideFiles.read("old1")).toEqual(["o1"]);
  const f = a.rides.rides.file("new1");
  f.append("n1");
  f.append("n2");
  const area = await indexedDbRideFileStore(() => undefined, "C");
  expect(await area.read("new1")).toEqual(["n1", "n2"]);
  stop?.();
});
