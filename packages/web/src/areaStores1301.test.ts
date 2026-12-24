import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { indexedDbDeviceStore } from "./deviceStore";
import { indexedDbLibraryStore, indexedDbRideFileStore } from "./storage";

const workout = { id: "w1", name: "W", text: "t" };
const plan = { date: "2026-12-14", name: "W", text: "t", load: null };
const profile = { ftp: 200 };

describe("1301 areas", () => {
  it("1301-S1 library store of area b does not see area a", async () => {
    const a = await indexedDbLibraryStore("a");
    await a.putWorkout(workout);
    await a.putPlan(plan);
    await a.putProfile(profile);
    const b = await indexedDbLibraryStore("b");
    expect(await b.listWorkouts()).toEqual([]);
    expect(await b.listPlans()).toEqual([]);
    expect(await b.getProfile()).toBeNull();
    const again = await indexedDbLibraryStore("a");
    expect((await again.listWorkouts()).map((w) => w.id)).toEqual(["w1"]);
    expect(await again.listPlans()).toEqual([plan]);
    expect(await again.getProfile()).toEqual(profile);
  });

  it("1301-S2 Ride File of area b does not see area a", async () => {
    const errors: unknown[] = [];
    const a = await indexedDbRideFileStore((e) => errors.push(e), "ra");
    const f = a.file("r1");
    for (const l of ["l1", "l2", "l3"]) f.append(l);
    const b = await indexedDbRideFileStore((e) => errors.push(e), "rb");
    expect(await b.ids()).toEqual([]);
    expect(await b.read("r1")).toEqual([]);
    expect(await a.ids()).toEqual(["r1"]);
    expect(await a.read("r1")).toEqual(["l1", "l2", "l3"]);
    expect(errors).toEqual([]);
  });

  it("1301-S3 device store of area b does not see area a", async () => {
    const a = await indexedDbDeviceStore<{ n: number }>(undefined, "da");
    await a.save("ride", [{ n: 1 }]);
    await a.outbox.save("uploads", [{ id: "o1", failures: 0, lastTriedAt: 1 }]);
    await a.confirmed?.save("ride", { x: "1" });
    const b = await indexedDbDeviceStore<{ n: number }>(undefined, "db");
    expect(await b.load("ride")).toEqual([]);
    expect(await b.outbox.load("uploads")).toEqual([]);
    expect(await b.confirmed?.load("ride")).toEqual({});
    expect(await a.load("ride")).toEqual([{ n: 1 }]);
  });

  it("1301-S4 areas open databases named by account", async () => {
    await indexedDbLibraryStore("acc_1");
    await indexedDbDeviceStore(undefined, "acc_1");
    await indexedDbDeviceStore("custom", "acc_1");
    const names = (await indexedDB.databases()).map((d) => d.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "browser-turbo-controller@acc_1",
        "browser-turbo-controller-device-store@acc_1",
        "custom@acc_1",
      ]),
    );
  });

  it("1301-S5 data saved with no area stays out of areas", async () => {
    const lib = await indexedDbLibraryStore();
    await lib.putWorkout({ id: "w9", name: "N", text: "t" });
    const dev = await indexedDbDeviceStore<number>();
    await dev.save("k", [9]);
    const area = await indexedDbLibraryStore("z");
    expect(await area.listWorkouts()).toEqual([]);
    expect(
      await (await indexedDbDeviceStore<number>(undefined, "z")).load("k"),
    ).toEqual([]);
    expect(
      (await (await indexedDbLibraryStore()).listWorkouts()).map((w) => w.id),
    ).toEqual(["w9"]);
    expect(await (await indexedDbDeviceStore<number>()).load("k")).toEqual([9]);
  });
});

it("1834-S1 the Ride File ids are listed without a storage cursor", async () => {
  const errors: unknown[] = [];
  const store = await indexedDbRideFileStore((e) => errors.push(e), "nocursor");
  for (const id of ["r2", "r1"]) {
    const f = store.file(id);
    f.append(`${id}-a`);
    f.append(`${id}-b`);
  }
  expect(await store.read("r2")).toEqual(["r2-a", "r2-b"]);
  const refuse = () => {
    throw new DOMException("Unable to open cursor", "UnknownError");
  };
  const spies = [
    vi.spyOn(IDBIndex.prototype, "openCursor").mockImplementation(refuse),
    vi.spyOn(IDBIndex.prototype, "openKeyCursor").mockImplementation(refuse),
    vi.spyOn(IDBObjectStore.prototype, "openCursor").mockImplementation(refuse),
    vi
      .spyOn(IDBObjectStore.prototype, "openKeyCursor")
      .mockImplementation(refuse),
  ];
  const answer = await store.ids().catch((e: unknown) => e);
  for (const spy of spies) spy.mockRestore();
  expect(answer).toEqual(["r1", "r2"]);
  expect(errors).toEqual([]);
});
