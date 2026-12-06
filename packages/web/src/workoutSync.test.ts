import { memoryLibraryStore } from "@turbo/core";
import { describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startPlanSync, startWorkoutSync } from "./workoutSync.js";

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
const auth = (id: string | null): AuthClient => ({
  user: () => (id ? { id, name: null, email: null } : null),
  token: async () => (id ? "t" : null),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
});
const settle = () => new Promise((r) => setTimeout(r, 20));
const server = () => {
  const sent: { id: string; deleted: boolean }[] = [];
  const fetcher: typeof fetch = async (u, init) => {
    if (init?.method === "PUT") {
      sent.push({ ...JSON.parse(String(init.body)), deleted: false });
      return new Response("{}");
    }
    if (init?.method === "DELETE") {
      sent.push({
        id: new URL(String(u), "http://x").searchParams.get("id") ?? "",
        deleted: true,
      });
      return new Response("{}");
    }
    return new Response(JSON.stringify({ workouts: [] }));
  };
  return { sent, fetcher };
};

describe("web workout sync", () => {
  it("sends a saved and a deleted Workout when signed in", async () => {
    browser();
    const s = server();
    const sync = startWorkoutSync({
      store: memoryLibraryStore(),
      onApplied: () => {},
      load: async () => auth("u1"),
      fetcher: s.fetcher,
      enabled: () => true,
    });
    await sync.store.putWorkout({ id: "a", name: "A", text: "5m 100%" });
    await settle();
    await sync.store.deleteWorkout("a");
    await settle();
    expect(s.sent.map((c) => [c.id, c.deleted])).toEqual([
      ["a", false],
      ["a", true],
    ]);
  });

  it("keeps working and sends nothing when signed out", async () => {
    browser();
    const s = server();
    const store = memoryLibraryStore();
    const sync = startWorkoutSync({
      store,
      onApplied: () => {},
      load: async () => auth(null),
      fetcher: s.fetcher,
      enabled: () => true,
    });
    await sync.store.putWorkout({ id: "a", name: "A", text: "5m 100%" });
    await settle();
    expect(s.sent).toEqual([]);
    expect(await store.listWorkouts()).toHaveLength(1);
  });

  it("riding is unaffected when the server fails", async () => {
    browser();
    const store = memoryLibraryStore();
    const sync = startWorkoutSync({
      store,
      onApplied: () => {},
      load: async () => auth("u1"),
      fetcher: async () => new Response("no", { status: 500 }),
      enabled: () => true,
    });
    await sync.store.putWorkout({ id: "a", name: "A", text: "5m 100%" });
    await settle();
    expect(await store.listWorkouts()).toHaveLength(1);
  });
});

describe("web plan sync", () => {
  it("sends a planned and a removed plan, and the Calendar keeps local plans when offline", async () => {
    browser();
    const sent: { id: string; deleted: boolean; load: number | null }[] = [];
    const fetcher: typeof fetch = async (u, init) => {
      if (String(u) !== "/api/plans") return new Response("{}");
      if (init?.method === "PUT") {
        sent.push(JSON.parse(String(init.body)));
        return new Response("{}");
      }
      return new Response(JSON.stringify({ plans: [] }));
    };
    const sync = startPlanSync({
      store: memoryLibraryStore(),
      onApplied: () => {},
      load: async () => auth("u1"),
      fetcher,
      enabled: () => true,
    });
    await settle();
    const plan = { date: "2026-12-01", name: "Sweet", text: "5m", load: 40 };
    await sync.store.putPlan(plan);
    await settle();
    await sync.store.deletePlan("2026-12-01");
    await settle();
    expect(sent.map((c) => [c.id, c.deleted, c.load])).toEqual([
      ["2026-12-01", false, 40],
      ["2026-12-01", true, null],
    ]);

    const offline = startPlanSync({
      store: memoryLibraryStore(),
      onApplied: () => {},
      load: async () => auth(null),
      enabled: () => true,
    });
    await offline.store.putPlan(plan);
    expect(await offline.store.listPlans()).toEqual([plan]);
  });
});
