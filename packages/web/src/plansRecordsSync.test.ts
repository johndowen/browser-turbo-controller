import { memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startPlanSync } from "./workoutSync.js";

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
    if (u.pathname !== "/api/records-plans") return json({}, 404);
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const p = JSON.parse(String(init.body));
      rows.set(p.date, p);
      return json({ ok: true });
    }
    if (init?.method === "DELETE") {
      if (id) rows.delete(id);
      return json({ ok: true });
    }
    return json({ plans: [...rows.values()] });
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
  const sync = startPlanSync({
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
  sync: { store: { listPlans(): Promise<{ name: string }[]> } };
}) => (await i.sync.store.listPlans()).map((p) => p.name).sort();
const p = (date: string, name: string) => ({
  date,
  name,
  text: "Warmup\n-2m 50%",
  load: null,
});

it("798-S1 a Plan created on one instance reaches the other", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putPlan(p("2026-12-01", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(b)).toEqual(["Tempo"]);
});

it("798-S2 the later change wins on both and nobody is asked", async () => {
  const api = recordsApi();
  const clockA = { at: 100 };
  const clockB = { at: 100 };
  const a = instance(api, clockA);
  const b = instance(api, clockB);
  await settle();
  await a.sync.store.putPlan(p("2026-12-01", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  clockA.at = 200;
  clockB.at = 300;
  await a.sync.store.putPlan(p("2026-12-01", "From A"));
  await b.sync.store.putPlan(p("2026-12-01", "From B"));
  await settle();
  a.sync.trigger();
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(a)).toEqual(["From B"]);
  expect(await names(b)).toEqual(["From B"]);
});

it("798-S3 a Plan deleted offline is gone from both and stays gone", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putPlan(p("2026-12-01", "Tempo"));
  await settle();
  b.sync.trigger();
  await settle();
  expect(await names(b)).toEqual(["Tempo"]);
  api.state.offline = true;
  await a.sync.store.deletePlan("2026-12-01");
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

it("798-S4 a wiped device gets every Plan from the account and none deleted", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putPlan(p("2026-12-01", "Tempo"));
  await a.sync.store.putPlan(p("2026-12-02", "Sweet spot"));
  await a.sync.store.putPlan(p("2026-12-03", "Gone"));
  await settle();
  await a.sync.store.deletePlan("2026-12-03");
  await settle();
  const wiped = instance(api, { at: 100 });
  await settle();
  expect(await names(wiped)).toEqual(["Sweet spot", "Tempo"]);
});
