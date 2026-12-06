import { memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startWorkoutSync } from "./workoutSync.js";

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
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

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

const recordsApi = () => {
  const rows = new Map<string, Record<string, unknown>>();
  const state = { offline: false };
  const fetcher: typeof fetch = async (url, init) => {
    if (state.offline) throw new Error("offline");
    const u = new URL(String(url), "http://x");
    if (u.pathname !== "/api/records-workouts") return json({}, 404);
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const w = JSON.parse(String(init.body));
      rows.set(w.id, w);
      return json({ ok: true });
    }
    if (init?.method === "DELETE") {
      if (id) rows.delete(id);
      return json({ ok: true });
    }
    return json({ workouts: [...rows.values()] });
  };
  return { fetcher, rows, state };
};

const stored = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

const instance = (
  api: ReturnType<typeof recordsApi>,
  clock: { at: number },
  storage = stored(),
  raw = memoryLibraryStore(),
) => {
  const sync = startWorkoutSync({
    store: raw,
    storage,
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    now: () => clock.at,
  });
  return { raw, storage, sync };
};

const settle = () => vi.advanceTimersByTimeAsync(5000);
const names = async (i: {
  sync: { store: { listWorkouts(): Promise<{ name: string }[]> } };
}) => (await i.sync.store.listWorkouts()).map((w) => w.name).sort();
const w = (id: string, name: string) => ({ id, name, text: "Warmup\n-2m 50%" });

it("797-S1 a Workout created on one instance reaches the other", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putWorkout(w("w1", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(b)).toEqual(["Tempo"]);
});

it("797-S2 the later change wins on both and nobody is asked", async () => {
  const api = recordsApi();
  const clockA = { at: 100 };
  const clockB = { at: 100 };
  const a = instance(api, clockA);
  const b = instance(api, clockB);
  await settle();
  await a.sync.store.putWorkout(w("w1", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  clockA.at = 200;
  clockB.at = 300;
  await a.sync.store.putWorkout(w("w1", "From A"));
  await b.sync.store.putWorkout(w("w1", "From B"));
  await settle();
  a.sync.trigger();
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(a)).toEqual(["From B"]);
  expect(await names(b)).toEqual(["From B"]);
});

it("797-S3 a Workout deleted offline is gone from both and stays gone", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putWorkout(w("w1", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(b)).toEqual(["Tempo"]);
  api.state.offline = true;
  await a.sync.store.deleteWorkout("w1");
  await settle();
  api.state.offline = false;
  a.sync.trigger();
  await settle();
  b.sync.trigger();
  await settle();
  a.sync.trigger();
  await settle();
  expect(await names(a)).toEqual([]);
  expect(await names(b)).toEqual([]);
  expect(api.rows.size).toBe(0);
});

it("797-S4 a wiped device gets every Workout from the account and none deleted", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putWorkout(w("w1", "Tempo"));
  await a.sync.store.putWorkout(w("w2", "Sweet spot"));
  await a.sync.store.putWorkout(w("w3", "Gone"));
  await settle();
  await a.sync.store.deleteWorkout("w3");
  await settle();
  const wiped = instance(api, { at: 100 });
  await settle();
  expect(await names(wiped)).toEqual(["Sweet spot", "Tempo"]);
});
