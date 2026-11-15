import { describe, expect, test } from "vitest";
import {
  asSyncedPlan,
  fakeWorkoutServer,
  type LocalWorkouts,
  memoryWorkoutSyncState,
  planShape,
  type SyncedPlan,
  WorkoutSync,
  workoutShape,
} from "./workoutSync.js";

type W = { id: string; name: string; text: string };

function device(start: W[] = [], clock = { t: 1_000 }) {
  const items = new Map<string, W>(start.map((w) => [w.id, w]));
  const local: LocalWorkouts = {
    list: async () => [...items.values()],
    put: async (w) => void items.set(w.id, { ...w }),
    remove: async (id) => void items.delete(id),
  };
  const state = memoryWorkoutSyncState();
  const sync = new WorkoutSync({
    state,
    local,
    now: () => clock.t,
    shape: workoutShape,
  });
  return {
    sync,
    clock,
    items,
    save(w: W) {
      items.set(w.id, w);
      sync.saved(w);
    },
    remove(id: string) {
      items.delete(id);
      sync.deleted(id);
    },
  };
}
const w = (id: string, name = id, text = "5m 100%"): W => ({ id, name, text });

test("a Workout created on one browser appears on another", async () => {
  const server = fakeWorkoutServer(() => 1_000);
  const a = device();
  a.save(w("x", "Sweet"));
  expect(await a.sync.sync("u1", server)).toBe(true);
  const b = device();
  await b.sync.sync("u1", server);
  expect(b.items.get("x")).toEqual(w("x", "Sweet"));
});

test("a later edit on another browser replaces the earlier one", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const a = device();
  const b = device();
  a.save(w("x", "One"));
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  b.clock.t = 2_000;
  b.save(w("x", "Two"));
  await b.sync.sync("u1", server);
  await a.sync.sync("u1", server);
  expect(a.items.get("x")?.name).toBe("Two");
});

test("a delete stays deleted on a browser that was offline", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const a = device();
  const b = device();
  a.save(w("x"));
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  a.clock.t = 2_000;
  a.remove("x");
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  expect(b.items.has("x")).toBe(false);
  await b.sync.sync("u1", server);
  expect(server.rows.x?.deleted).toBe(true);
});

test("a delete beats an older edit made offline on another browser", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const a = device();
  const b = device();
  a.save(w("x"));
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  b.clock.t = 2_000;
  b.save(w("x", "Edited offline"));
  a.clock.t = 3_000;
  a.remove("x");
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  expect(b.items.has("x")).toBe(false);
  expect(server.rows.x?.deleted).toBe(true);
});

test("an edit made after a delete on another browser is kept", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const a = device();
  const b = device();
  a.save(w("x"));
  await a.sync.sync("u1", server);
  await b.sync.sync("u1", server);
  a.clock.t = 2_000;
  a.remove("x");
  await a.sync.sync("u1", server);
  b.clock.t = 3_000;
  b.save(w("x", "Revived"));
  await b.sync.sync("u1", server);
  await a.sync.sync("u1", server);
  expect(a.items.get("x")?.name).toBe("Revived");
});

test("changes made offline are sent in order when the server returns", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const a = device();
  await a.sync.sync("u1", server);
  server.down = true;
  a.clock.t = 2_000;
  a.save(w("x", "One"));
  a.clock.t = 3_000;
  a.save(w("y"));
  expect(await a.sync.sync("u1", server)).toBe(false);
  expect(a.sync.pending).toBe(2);
  server.down = false;
  expect(await a.sync.sync("u1", server)).toBe(true);
  expect(server.log.map((c) => c.id)).toEqual(["x", "y"]);
});

test("first sign-in merges local and account Workouts and deletes nothing", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const other = device();
  other.save(w("shared", "Account copy"));
  other.save(w("acct", "Account only"));
  await other.sync.sync("u1", server);
  const a = device([w("shared", "Local copy"), w("mine", "Local only")]);
  await a.sync.sync("u1", server);
  expect([...a.items.keys()].sort()).toEqual(["acct", "mine", "shared"]);
  expect(a.items.get("shared")?.name).toBe("Account copy");
  expect(server.rows.mine?.deleted).toBe(false);
  expect(server.rows.mine?.name).toBe("Local only");
});

test("first sign-in does not delete a local Workout the account has deleted", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const other = device();
  other.save(w("x"));
  await other.sync.sync("u1", server);
  other.clock.t = 2_000;
  other.remove("x");
  await other.sync.sync("u1", server);
  const a = device([w("x")], { t: 5_000 });
  await a.sync.sync("u1", server);
  expect(a.items.has("x")).toBe(true);
});

test("a failed pull leaves local Workouts alone and is reported", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  server.down = true;
  const a = device([w("x")]);
  expect(await a.sync.sync("u1", server)).toBe(false);
  expect(a.items.has("x")).toBe(true);
});

test("an outbox reloaded from storage is still cleared after sending", async () => {
  const server = fakeWorkoutServer(() => 9_000);
  const state = memoryWorkoutSyncState();
  const reloading = {
    load: () => JSON.parse(JSON.stringify(state.load())),
    save: state.save,
  };
  const sync = new WorkoutSync({
    state: reloading,
    local: {
      list: async () => [],
      put: async () => {},
      remove: async () => {},
    },
    now: () => 1_000,
    shape: workoutShape,
  });
  sync.saved(w("x"));
  expect(await sync.sync("u1", server)).toBe(true);
  expect(sync.pending).toBe(0);
});

describe("planned Workouts follow the Rider", () => {
  type P = SyncedPlan;
  const plan = (date: string, name = "Sweet", load: number | null = 50): P => ({
    id: date,
    name,
    text: "5m 100%",
    load,
  });
  function planDevice(start: P[] = []) {
    const clock = { t: 1_000 };
    const items = new Map(start.map((p) => [p.id, p]));
    const local: LocalWorkouts<P> = {
      list: async () => [...items.values()],
      put: async (p) => void items.set(p.id, { ...p }),
      remove: async (id) => void items.delete(id),
    };
    const sync = new WorkoutSync<P>({
      state: memoryWorkoutSyncState<P>(),
      local,
      now: () => clock.t,
      shape: planShape,
    });
    return { sync, items, clock };
  }

  test("a plan keeps its copy, load and date on another browser", async () => {
    const server = fakeWorkoutServer<P>(() => 9_000);
    const a = planDevice();
    a.items.set("2026-12-01", plan("2026-12-01", "Copy", 72));
    a.sync.saved(plan("2026-12-01", "Copy", 72));
    await a.sync.sync("u1", server);
    const b = planDevice();
    await b.sync.sync("u1", server);
    expect(b.items.get("2026-12-01")).toEqual(plan("2026-12-01", "Copy", 72));
  });

  test("two browsers planning the same date settle on the later edit", async () => {
    const server = fakeWorkoutServer<P>(() => 9_000);
    const a = planDevice();
    const b = planDevice();
    a.sync.saved(plan("2026-12-01", "Early"));
    b.clock.t = 2_000;
    b.sync.saved(plan("2026-12-01", "Late"));
    await b.sync.sync("u1", server);
    await a.sync.sync("u1", server);
    expect(a.items.get("2026-12-01")?.name).toBe("Late");
  });

  test("a removed plan stays removed on a browser that was offline", async () => {
    const server = fakeWorkoutServer<P>(() => 9_000);
    const a = planDevice();
    const b = planDevice();
    a.items.set("2026-12-01", plan("2026-12-01"));
    a.sync.saved(plan("2026-12-01"));
    await a.sync.sync("u1", server);
    await b.sync.sync("u1", server);
    a.clock.t = 2_000;
    a.items.delete("2026-12-01");
    a.sync.deleted("2026-12-01");
    await a.sync.sync("u1", server);
    await b.sync.sync("u1", server);
    expect(b.items.has("2026-12-01")).toBe(false);
    expect(server.rows["2026-12-01"]?.load).toBeNull();
  });

  test("first sign-in merges local and account plans, deleting nothing", async () => {
    const server = fakeWorkoutServer<P>(() => 9_000);
    const a = planDevice();
    a.items.set("2026-12-01", plan("2026-12-01", "Account"));
    a.sync.saved(plan("2026-12-01", "Account"));
    await a.sync.sync("u1", server);
    const b = planDevice([plan("2026-12-02", "Local")]);
    await b.sync.sync("u1", server);
    expect([...b.items.keys()].sort()).toEqual(["2026-12-01", "2026-12-02"]);
    expect(server.rows["2026-12-02"]?.name).toBe("Local");
  });
});

test("a plan is identified by its date and a failed sync backs off", async () => {
  expect(
    asSyncedPlan({ date: "2026-12-01", name: "N", text: "t", load: 3 }),
  ).toEqual({ id: "2026-12-01", name: "N", text: "t", load: 3 });
  const server = fakeWorkoutServer(() => 1_000);
  server.down = true;
  const a = device();
  expect(await a.sync.sync("u1", server)).toBe(false);
  expect(a.sync.retryInMs).toBeGreaterThan(0);
});
