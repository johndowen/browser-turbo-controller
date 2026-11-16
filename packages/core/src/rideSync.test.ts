import { describe, expect, it } from "vitest";
import {
  fakeRideServer,
  listRides,
  memoryRideFileStore,
  Ride,
  RideSync,
  simulatedTurbo,
} from "./index.js";

function finishedRide(
  store: ReturnType<typeof memoryRideFileStore>,
  id: string,
  startMs = 1_700_000_000_000,
  ticks = 30,
) {
  let now = startMs;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < ticks; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
}
const unfinished = (
  store: ReturnType<typeof memoryRideFileStore>,
  id: string,
) => {
  let now = 1_700_000_100_000;
  const result = Ride.start({
    name: "Half",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo: simulatedTurbo(),
    heartRateStrap: null,
    clock: { now: () => now++ },
    file: store.file(id),
  });
  if (!result.ok) throw new Error(result.message);
};

describe("Rides follow the Rider", () => {
  it("a Ride finished on one browser appears on another with its full file", async () => {
    const a = memoryRideFileStore();
    const b = memoryRideFileStore();
    const server = fakeRideServer();
    finishedRide(a, "r1");
    expect(await new RideSync(a).sync(server)).toBe(true);
    expect(await new RideSync(b).sync(server)).toBe(true);
    expect(await b.read("r1")).toEqual(await a.read("r1"));
    expect(await listRides(b)).toEqual(await listRides(a));
    expect(server.rows.get("r1")).toMatchObject({
      name: "Sweet",
      source: "power",
    });
  });

  it("uploads a Ride once, however often it syncs", async () => {
    const a = memoryRideFileStore();
    const server = fakeRideServer();
    finishedRide(a, "r1");
    const sync = new RideSync(a);
    await sync.sync(server);
    await sync.sync(server);
    await new RideSync(a).sync(server);
    expect(server.uploads).toBe(1);
    expect(server.rows.size).toBe(1);
  });

  it("a failed upload is retried later without a duplicate", async () => {
    const a = memoryRideFileStore();
    const server = fakeRideServer();
    finishedRide(a, "r1");
    server.failNext = true;
    const sync = new RideSync(a);
    expect(await sync.sync(server)).toBe(false);
    expect(server.rows.size).toBe(0);
    expect(sync.retryInMs).toBeGreaterThan(0);
    expect(await sync.sync(server)).toBe(true);
    expect(server.rows.size).toBe(1);
    expect(server.files.size).toBe(1);
  });

  it("a network failure never touches the local Rides", async () => {
    const a = memoryRideFileStore();
    finishedRide(a, "r1");
    const before = await a.read("r1");
    const down = {
      ...fakeRideServer(),
      list: async () => {
        throw new Error("offline");
      },
    };
    expect(await new RideSync(a).sync(down)).toBe(false);
    expect(await a.read("r1")).toEqual(before);
  });

  it("first sign-in merges local Rides with the account's, no duplicates, nothing deleted", async () => {
    const a = memoryRideFileStore();
    const b = memoryRideFileStore();
    const server = fakeRideServer();
    finishedRide(a, "shared", 1_700_000_000_000);
    finishedRide(a, "only-a", 1_700_001_000_000, 45);
    await new RideSync(a).sync(server);
    finishedRide(b, "shared", 1_700_000_000_000);
    finishedRide(b, "only-b", 1_700_002_000_000, 60);
    await new RideSync(b).sync(server);
    expect([...server.rows.keys()].sort()).toEqual([
      "only-a",
      "only-b",
      "shared",
    ]);
    expect((await b.ids()).sort()).toEqual(["only-a", "only-b", "shared"]);
    expect(server.uploads).toBe(3);
  });

  it("recognises the same Ride when the devices' start times are further apart than the window", async () => {
    const a = memoryRideFileStore();
    const b = memoryRideFileStore();
    const server = fakeRideServer();
    finishedRide(a, "from-a", 1_700_000_000_000);
    await new RideSync(a).sync(server);
    finishedRide(b, "from-b", 1_700_000_600_000);
    await new RideSync(b).sync(server);
    expect([...server.rows.keys()]).toEqual(["from-a"]);
    expect(server.uploads).toBe(1);
  });

  it("does not upload a Ride that is not finished", async () => {
    const a = memoryRideFileStore();
    const server = fakeRideServer();
    unfinished(a, "half");
    await new RideSync(a).sync(server);
    expect(server.rows.size).toBe(0);
  });
});
