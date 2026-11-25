import { describe, expect, it } from "vitest";
import type { OutdoorRide } from "./fitImport.js";
import {
  fakeRideServer,
  ImportedRideSync,
  importedServerId,
  listRides,
  markRideDeleted,
  memoryDeletedRides,
  memoryRideFileStore,
  outdoorRideId,
  type RideServer,
  RideSync,
  readOutdoorRide,
} from "./index.js";

const ride: OutdoorRide = {
  identity: "1700000000000:abc def",
  startedAt: 1_700_000_000_000,
  samples: [
    {
      ts: 1_700_000_000_000,
      power: 150,
      heartRate: 120,
      cadence: 80,
      speed: 8,
      distance: 0,
    },
  ],
  summary: {
    durationSeconds: 3600,
    elapsedSeconds: 3600,
    averagePower: 150,
    averageHeartRate: 120,
    averageCadence: 80,
    maxPower: 200,
    maxHeartRate: 150,
    averageSpeed: 8,
    distanceMeters: 28000,
  },
  load: { load: 55, method: "power", ftp: 200, thresholdHeartRate: null },
  name: "Lunch spin",
  indoor: true,
};
const id = outdoorRideId(ride);
const lines = (r: OutdoorRide) => [
  JSON.stringify({ type: "outdoor-ride", ts: r.startedAt, ride: r }),
];
const device = (initial: readonly string[] = []) => {
  const store = memoryRideFileStore();
  const f = store.file(id);
  for (const l of initial) f.append(l);
  return store;
};

describe("imported Rides follow the Rider", () => {
  it("an import on one device arrives on the other with its indoor classification", async () => {
    const server = fakeRideServer();
    const a = device(lines(ride));
    const b = memoryRideFileStore();
    expect(await new ImportedRideSync(a).sync(server)).toBe(true);
    expect(server.rows.size).toBe(1);
    expect(await new ImportedRideSync(b).sync(server)).toBe(true);
    expect(await b.ids()).toEqual([id]);
    expect(readOutdoorRide(await b.read(id))?.indoor).toBe(true);
    expect((await listRides(b)).length).toBe(1);
  });

  it("sends nothing twice and adds no duplicate on either device", async () => {
    const server = fakeRideServer();
    const a = device(lines(ride));
    const b = device(lines(ride));
    await new ImportedRideSync(a).sync(server);
    await new ImportedRideSync(b).sync(server);
    await new ImportedRideSync(a).sync(server);
    expect(server.uploads).toBe(1);
    expect(await b.read(id)).toHaveLength(1);
  });

  it("retries a failed first request", async () => {
    const server = fakeRideServer();
    server.failNext = true;
    const sync = new ImportedRideSync(device(lines(ride)));
    expect(await sync.sync(server)).toBe(false);
    expect(sync.retryInMs).toBeGreaterThan(0);
    expect(await sync.sync(server)).toBe(true);
    expect(server.rows.size).toBe(1);
  });

  it("a late sign-in sends Rides imported while signed out", async () => {
    const server = fakeRideServer();
    const a = device(lines(ride));
    expect(server.uploads).toBe(0);
    await new ImportedRideSync(a).sync(server);
    expect([...server.rows.keys()]).toEqual([importedServerId(id)]);
  });

  it("keeps imported and recorded Rides apart on the shared server", async () => {
    const server = fakeRideServer();
    const a = device(lines(ride));
    await new ImportedRideSync(a).sync(server);
    const b = memoryRideFileStore();
    await new RideSync(b).sync(server);
    expect(await b.ids()).toEqual([]);
  });

  it("sends only a plain id and no raw time or file identity", () => {
    expect(importedServerId(id)).toMatch(/^imp_[0-9a-f]{24}$/);
  });

  describe("one same-Ride rule, whatever the order", () => {
    const near: OutdoorRide = {
      ...ride,
      identity: "1700000060000:other file",
      startedAt: ride.startedAt + 60_000,
    };
    const apart: OutdoorRide = {
      ...ride,
      identity: "1700003600000:later ride",
      startedAt: ride.startedAt + 3_600_000,
      summary: {
        ...ride.summary,
        durationSeconds: ride.summary.durationSeconds + 300,
      },
    };
    const holding = (...rides: OutdoorRide[]) => {
      const store = memoryRideFileStore();
      for (const r of rides)
        for (const l of lines(r)) store.file(outdoorRideId(r)).append(l);
      return store;
    };
    const sync = async (
      store: ReturnType<typeof holding>,
      server: RideServer,
    ) => {
      await new ImportedRideSync(store).sync(server);
      await new RideSync(store).sync(server);
    };

    it("import then sync: a Ride imported before the sync is not brought in again", async () => {
      const server = fakeRideServer();
      await new ImportedRideSync(holding(ride)).sync(server);
      const second = holding(near);
      await sync(second, server);
      expect(await second.ids()).toEqual([outdoorRideId(near)]);
      expect(server.rows.size).toBe(1);
    });

    it("two devices importing the same history end with one copy of each Ride", async () => {
      const server = fakeRideServer();
      const a = holding(ride, apart);
      const b = holding(near, apart);
      await sync(a, server);
      await sync(b, server);
      await sync(a, server);
      expect(server.rows.size).toBe(2);
      expect((await listRides(a)).length).toBe(2);
      expect((await listRides(b)).length).toBe(2);
    });

    it("a Ride whose start differs by more than the window is still the same Ride", async () => {
      const server = fakeRideServer();
      const later: OutdoorRide = {
        ...ride,
        identity: "1700000600000:renamed file",
        startedAt: ride.startedAt + 600_000,
      };
      await new ImportedRideSync(holding(ride)).sync(server);
      const second = holding(later);
      await sync(second, server);
      expect((await listRides(second)).length).toBe(1);
      expect(server.rows.size).toBe(1);
    });

    it("Rides that already exist twice are left as they are by a sync", async () => {
      const server = fakeRideServer();
      const twice = holding(ride, near);
      await sync(twice, server);
      expect((await listRides(twice)).length).toBe(2);
    });

    it("Rides further apart than the window stay two Rides", async () => {
      const server = fakeRideServer();
      await new ImportedRideSync(holding(ride)).sync(server);
      const second = holding(apart);
      await sync(second, server);
      expect((await listRides(second)).length).toBe(2);
      expect(server.rows.size).toBe(2);
    });
  });
});

describe("a deleted Ride stays deleted", () => {
  it("a later sync does not bring a deleted Ride back", async () => {
    const server = fakeRideServer();
    const a = device(lines(ride));
    const deleted = memoryDeletedRides();
    await new ImportedRideSync(a, deleted).sync(server);
    a.file(id, await a.read(id)).clear();
    markRideDeleted(deleted, id);
    await new ImportedRideSync(a, deleted).sync(server);
    await new RideSync(a, deleted).sync(server);
    expect(await a.ids()).toEqual([]);
  });

  it("a later sync does not bring a deleted recorded Ride back", async () => {
    const server = fakeRideServer();
    server.rows.set("r1", {
      id: "r1",
      startedAt: 5,
      durationSeconds: 60,
      load: 10,
      source: "power",
      name: "x",
    });
    server.files.set("r1", []);
    const store = memoryRideFileStore();
    const deleted = memoryDeletedRides();
    markRideDeleted(deleted, "r1");
    await new RideSync(store, deleted).sync(server);
    expect(await store.ids()).toEqual([]);
  });
});
