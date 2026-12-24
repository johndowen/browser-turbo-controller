import { readFileSync } from "node:fs";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import type { PlannedWorkout, StoredWorkout } from "@turbo/core";
import {
  handlePlanRecords,
  type PlanRecordRow,
} from "server/api/_lib/planRecords.js";
import {
  handleWorkoutRecords,
  type WorkoutRecordRow,
} from "server/api/_lib/workoutRecords.js";
import { afterEach, beforeEach, expect, it } from "vitest";
import { fetchAccountPlans, PLANS_KEY } from "./accountPlans.js";
import { fetchSavedWorkouts, WORKOUTS_KEY } from "./accountWorkouts.js";

const mod = await import("./deviceRecordsCopy.js").catch(() => undefined);

beforeEach(() => onlineManager.setOnline(true));
afterEach(() => onlineManager.setOnline(true));

const NOW = 1_800_000_000_000;
const KEY = mod?.DEVICE_RECORDS_COPIED_KEY ?? "missing";

const w = (id: string, name: string, text: string): StoredWorkout => ({
  id,
  name,
  text,
});
const p = (
  date: string,
  name: string,
  text: string,
  load: number,
): PlannedWorkout => ({ date, name, text, load });

const storage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const account = (
  workouts: WorkoutRecordRow[],
  plans: PlanRecordRow[],
  refuse?: (method: string, body: { id?: string } | undefined) => boolean,
) => {
  const ws = new Map(workouts.map((r) => [r.id, r]));
  const ps = new Map(plans.map((r) => [r.date, r]));
  const calls: string[] = [];
  const auth = {
    verify: async (t: string) => (t === "tok" ? { userId: "u1" } : null),
  };
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push(`${method} ${u.pathname}`);
    if (refuse?.(method, body)) return new Response("{}", { status: 503 });
    const request = {
      method,
      authorization: new Headers(init?.headers).get("Authorization") ?? "",
      query: {},
      body,
      now: NOW,
    };
    const reply =
      u.pathname === "/api/records-plans"
        ? await handlePlanRecords(request, {
            auth,
            db: {
              list: async () => [...ps.values()],
              put: async (_u, r) => void ps.set(r.date, r),
              remove: async (_u, d) => void ps.delete(d),
            },
          })
        : await handleWorkoutRecords(request, {
            auth,
            db: {
              list: async () => [...ws.values()],
              put: async (_u, r) => void ws.set(r.id, r),
              remove: async (_u, id) => void ws.delete(id),
            },
          });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetcher, calls };
};

const deviceWorkouts = [w("a", "A", "-10m 60%"), w("b", "B", "-5m 90%")];
const devicePlans = [
  p("2026-12-01", "P1", "-30m 60%", 30),
  p("2026-12-24", "P2", "-20m 70%", 20),
];
const accountRows = () =>
  account(
    [{ id: "b", name: "B old", text: "-20m 80%", at: NOW - 1 }],
    [
      {
        date: "2026-12-24",
        name: "Account plan",
        text: "-15m 50%",
        load: 15,
        at: NOW - 1,
      },
    ],
  );
const restoredClient = () => {
  const client = new QueryClient();
  client.setQueryData(WORKOUTS_KEY, []);
  client.setQueryData(PLANS_KEY, []);
  client.setQueryData(["calendar"], []);
  return client;
};

it("1616-S1 copies only what the account lacks, never overwrites, and marks it done", async () => {
  const api = accountRows();
  const client = restoredClient();
  const store = storage();
  const done = await mod?.copyDeviceRecordsOnce({
    client,
    fetcher: api.fetcher,
    token: "tok",
    workouts: deviceWorkouts,
    plans: devicePlans,
    storage: store,
    key: KEY,
    now: () => NOW,
  });
  expect(done).toEqual({ workouts: 1, plans: 1 });
  const ws = await fetchSavedWorkouts(api.fetcher, "tok");
  expect(ws.map((x) => [x.id, x.name, x.text])).toEqual([
    ["b", "B old", "-20m 80%"],
    ["a", "A", "-10m 60%"],
  ]);
  const ps = await fetchAccountPlans(api.fetcher, "tok");
  expect(ps.map((x) => [x.date, x.name])).toEqual([
    ["2026-12-24", "Account plan"],
    ["2026-12-01", "P1"],
  ]);
  expect(
    client.getQueryData<StoredWorkout[]>(WORKOUTS_KEY)?.map((x) => x.id),
  ).toEqual(["b", "a"]);
  expect(
    client.getQueryData<{ date: string }[]>(PLANS_KEY)?.map((x) => x.date),
  ).toEqual(["2026-12-24", "2026-12-01"]);
  expect(client.getQueryState(["calendar"])?.isInvalidated).toBe(true);
  expect(store.getItem(KEY)).toBe("1");
});

it("1616-S2 runs once: the second start sends nothing and does not call the fetcher", async () => {
  const api = accountRows();
  const client = restoredClient();
  const store = storage();
  const args = {
    client,
    fetcher: api.fetcher,
    token: "tok",
    plans: devicePlans,
    storage: store,
    key: KEY,
    now: () => NOW,
  };
  const first = await mod?.copyDeviceRecordsOnce({
    ...args,
    workouts: deviceWorkouts,
  });
  const before = api.calls.length;
  const second = await mod?.copyDeviceRecordsOnce({
    ...args,
    workouts: [...deviceWorkouts, w("c", "C", "-8m 70%")],
  });
  expect(first).toEqual({ workouts: 1, plans: 1 });
  expect(second).toEqual({ workouts: 0, plans: 0 });
  expect(api.calls.length).toBe(before);
  const ws = await fetchSavedWorkouts(api.fetcher, "tok");
  expect(ws.map((x) => x.id).sort()).toEqual(["a", "b"]);
});

it("1616-S3 a refused send leaves the key unset and the next start sends what is missing", async () => {
  let failing = true;
  const bad = account(
    [],
    [],
    (m, b) => failing && m === "PUT" && b?.id === "b",
  );
  const store = storage();
  const args = {
    client: new QueryClient(),
    token: "tok",
    workouts: deviceWorkouts,
    plans: [],
    storage: store,
    key: KEY,
    now: () => NOW,
  };
  const failed = await mod
    ?.copyDeviceRecordsOnce({ ...args, fetcher: bad.fetcher })
    .then(
      () => undefined,
      (e: unknown) => e,
    );
  expect(failed).toEqual(new Error("Could not save the Workout."));
  expect(store.getItem(KEY)).toBeNull();
  failing = false;
  const ok = bad;
  const again = await mod?.copyDeviceRecordsOnce({
    ...args,
    client: new QueryClient(),
    fetcher: ok.fetcher,
  });
  expect(again).toEqual({ workouts: 1, plans: 0 });
  const ws = await fetchSavedWorkouts(ok.fetcher, "tok");
  expect(ws.map((x) => x.id)).toEqual(["a", "b"]);
  expect(store.getItem(KEY)).toBe("1");
});

it("1616-S4 App.tsx starts the copy and docs/storage.md lists its key", () => {
  const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  const docs = readFileSync(
    new URL("../../../docs/storage.md", import.meta.url),
    "utf8",
  );
  expect(app).toContain("useCopyDeviceRecords(planToken)");
  expect(app).toContain("copyDevice.mutate(storedLibrary)");
  expect(docs).toContain("`turbo.deviceRecordsCopied`");
});
