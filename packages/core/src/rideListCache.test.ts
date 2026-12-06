import { expect, it } from "vitest";
import {
  listRides,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const mod = await import("./rideListCache.js").catch(() => undefined);

const WORKOUT = "Warmup\n-30s 50%";

function recordRide(store: RideFileStore, id: string, startAt: number) {
  let now = startAt;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: `Ride ${id}`,
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(150);
  for (let i = 0; i < 5; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
}

function counted(store: RideFileStore) {
  const reads: string[] = [];
  const wrapped: RideFileStore = {
    ids: () => store.ids(),
    read: (id) => {
      reads.push(id);
      return store.read(id);
    },
    file: (id, lines) => store.file(id, lines),
  };
  return { wrapped, reads };
}

async function device(count: number) {
  const store = memoryRideFileStore();
  for (let i = 0; i < count; i++)
    recordRide(store, `r${i}`, 1_700_000_000_000 + i * 86_400_000);
  const held = new Map<string, string>();
  const storage = {
    getItem: (k: string) => held.get(k) ?? null,
    setItem: (k: string, v: string) => void held.set(k, v),
  };
  const cache = mod?.rideListCacheOn?.(storage);
  const first = counted(store);
  const shown = await listRides(first.wrapped, cache);
  return { store, cache, first, shown, storage };
}

it("998-S1 reopening the list reads no Ride File, even with a reloaded app", async () => {
  const { store, cache, shown, storage } = await device(200);
  const again = counted(store);
  const reopened = await listRides(again.wrapped, cache);
  expect(again.reads).toEqual([]);
  expect(reopened).toEqual(shown);
  const reloaded = counted(store);
  await listRides(reloaded.wrapped, mod?.rideListCacheOn?.(storage));
  expect(reloaded.reads).toEqual([]);
});

it("998-S2 one more finished Ride reads only the new Ride's file", async () => {
  const { store, cache } = await device(200);
  recordRide(store, "new", 1_800_000_000_000);
  const again = counted(store);
  const shown = await listRides(again.wrapped, cache);
  expect(again.reads).toEqual(["new"]);
  expect(shown).toHaveLength(201);
});

it("998-S3 a deleted Ride is gone and no Ride File is read", async () => {
  const { store, cache } = await device(200);
  store.file("r7").clear();
  const again = counted(store);
  const shown = await listRides(again.wrapped, cache);
  expect(again.reads).toEqual([]);
  expect(shown).toHaveLength(199);
  expect(shown.some((r) => r.id === "r7")).toBe(false);
});

it("998-S4 the first list reads each Ride File at most once", async () => {
  const { first, shown } = await device(200);
  expect(mod?.rideListCacheOn).toBeTypeOf("function");
  expect(first.reads).toHaveLength(200);
  expect(shown).toHaveLength(200);
  expect(new Set(first.reads).size).toBe(200);
});
