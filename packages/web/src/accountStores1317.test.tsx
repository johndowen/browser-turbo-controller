import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Open = typeof import("./takeover").openAccountStores;
let open: Open | undefined;
let TAKEOVER_KEY = "turbo.takeover";
const memory = new Map<string, string>();

beforeEach(async () => {
  memory.clear();
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  open = (await import("./takeover").catch(() => undefined))?.openAccountStores;
  TAKEOVER_KEY = (await import("./takeover")).TAKEOVER_KEY;
});

const opened = async (area: string | undefined) => {
  if (!open) throw new Error("openAccountStores is missing");
  return open(area, () => undefined);
};
const ride = async (area: string | undefined, id: string, lines: string[]) => {
  const { files } = await opened(area);
  const f = files.file(id, []);
  for (const l of lines) f.append(l);
  await files.read(id);
};
const w = (id: string) => ({ id, name: id, text: "t" });

describe("1317-S1 account B's stores hold none of account A's", () => {
  it("1317-S1 B lists none of A's Workouts, plans, Profile or Rides", async () => {
    memory.set(TAKEOVER_KEY, JSON.stringify({ account: "zz", done: true }));
    const a = await opened("A");
    await a.library.putWorkout(w("wa"));
    await a.library.putPlan({
      date: "2026-12-14",
      name: "P",
      text: "t",
      load: null,
    });
    await a.library.putProfile({ ftp: 250 });
    await ride("A", "ra", ["l1", "l2"]);
    const b = await opened("B");
    expect(await b.library.listWorkouts()).toEqual([]);
    expect(await b.library.listPlans()).toEqual([]);
    expect(await b.library.getProfile()).toBeNull();
    expect(await b.files.ids()).toEqual([]);
    expect(await b.device.load("rides")).toEqual([]);
  });
});

describe("1317-S2 A's data returns unchanged", () => {
  it("1317-S2 A's lines are identical after B was used", async () => {
    memory.set(TAKEOVER_KEY, JSON.stringify({ account: "zz", done: true }));
    const a = await opened("A");
    await a.library.putProfile({ ftp: 250 });
    await ride("A", "ra", ["l1", "l2", "l3"]);
    const before = await a.files.read("ra");
    const b = await opened("B");
    await b.library.putWorkout(w("wb"));
    const again = await opened("A");
    expect(await again.files.read("ra")).toEqual(before);
    expect(before).toHaveLength(3);
    expect((await again.library.getProfile())?.ftp).toBe(250);
    expect(await again.library.listWorkouts()).toEqual([]);
  });
});

describe("1317-S3 a remembered account opens offline", () => {
  it("1317-S3 opens A's area without network or auth and writes there", async () => {
    memory.set(TAKEOVER_KEY, JSON.stringify({ account: "A", done: true }));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const a = await opened("A");
    await a.library.putProfile({ ftp: 210 });
    await ride("A", "r1", ["x1", "x2"]);
    expect((await a.files.read("r1")).length).toBe(2);
    const none = await opened(undefined);
    expect(await none.files.ids()).toEqual([]);
  });
});

describe("1317-S4 the first account takes over the earlier data", () => {
  it("1317-S4 A sees the earlier data at once, B sees none", async () => {
    const before = await opened(undefined);
    await before.library.putWorkout(w("old"));
    await before.library.putProfile({ ftp: 180 });
    await ride(undefined, "old-ride", ["o1", "o2"]);
    const a = await opened("A");
    expect((await a.library.listWorkouts()).map((x) => x.id)).toEqual(["old"]);
    expect((await a.library.getProfile())?.ftp).toBe(180);
    expect(await a.files.ids()).toEqual(["old-ride"]);
    expect(JSON.parse(memory.get(TAKEOVER_KEY) ?? "{}")).toEqual({
      account: "A",
      done: true,
    });
    const b = await opened("B");
    expect(await b.library.listWorkouts()).toEqual([]);
    expect(await b.files.ids()).toEqual([]);
  });
});
