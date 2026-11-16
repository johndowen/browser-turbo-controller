import { describe, expect, it } from "vitest";
import type { OutdoorRide } from "./fitImport.js";
import {
  fakeRideServer,
  ImportedRideSync,
  importedServerId,
  listRides,
  memoryRideFileStore,
  outdoorRideId,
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
    const a = device();
    for (const l of lines(ride)) a.file(id).append(l);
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

  it("sends only a plain id and no raw time or file identity", async () => {
    expect(importedServerId(id)).toMatch(/^imp_[0-9a-f]{24}$/);
  });
});
