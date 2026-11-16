import { describe, expect, it } from "vitest";
import {
  fakeRideServer,
  isSameRide,
  listRides,
  memoryRideFileStore,
  Ride,
  RideSync,
  simulatedTurbo,
} from "./index.js";

const MORNING = new Date(2026, 10, 3, 8, 0, 0).getTime();
const EVENING = new Date(2026, 10, 3, 19, 0, 0).getTime();
const NEXT_DAY = new Date(2026, 10, 4, 8, 30, 0).getTime();
const base = {
  startedAt: MORNING,
  durationSeconds: 3600,
  load: 80,
  loadSource: "power",
  laps: [600, 1200, 1800],
};

describe("the same Ride when starts are further apart than the window", () => {
  it("same day with matching duration, load and laps is one Ride", () => {
    expect(isSameRide(base, { ...base, startedAt: EVENING })).toBe(true);
  });
  it("durations and laps may differ by a second or two", () => {
    expect(
      isSameRide(base, {
        ...base,
        startedAt: EVENING,
        durationSeconds: 3602,
        laps: [601, 1199, 1801],
      }),
    ).toBe(true);
  });
  it("a different duration stays separate", () => {
    expect(
      isSameRide(base, { ...base, startedAt: EVENING, durationSeconds: 3700 }),
    ).toBe(false);
  });
  it("a different load stays separate", () => {
    expect(isSameRide(base, { ...base, startedAt: EVENING, load: 95 })).toBe(
      false,
    );
  });
  it("different laps stay separate", () => {
    expect(
      isSameRide(base, { ...base, startedAt: EVENING, laps: [600, 1200] }),
    ).toBe(false);
    expect(
      isSameRide(base, {
        ...base,
        startedAt: EVENING,
        laps: [600, 1200, 1900],
      }),
    ).toBe(false);
  });
  it("load is ignored when computed differently; duration and laps decide", () => {
    expect(
      isSameRide(base, {
        ...base,
        startedAt: EVENING,
        load: 95,
        loadSource: "heart rate",
      }),
    ).toBe(true);
  });
  it("identical Rides on different days stay separate", () => {
    expect(isSameRide(base, { ...base, startedAt: NEXT_DAY })).toBe(false);
  });
});

function finishedRide(
  store: ReturnType<typeof memoryRideFileStore>,
  id: string,
  startMs: number,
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
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
}

describe("sync recognises the same Ride with far-apart starts", () => {
  it("sync arrival: the same Workout started hours later on the same day is not doubled", async () => {
    const server = fakeRideServer();
    const a = memoryRideFileStore();
    finishedRide(a, "a1", MORNING);
    await new RideSync(a).sync(server);
    const b = memoryRideFileStore();
    finishedRide(b, "b1", EVENING);
    await new RideSync(b).sync(server);
    expect((await listRides(b)).length).toBe(1);
    expect(server.rows.size).toBe(1);
  });

  it("the same Workout ridden on two days stays two Rides", async () => {
    const server = fakeRideServer();
    const a = memoryRideFileStore();
    finishedRide(a, "a1", MORNING);
    await new RideSync(a).sync(server);
    const b = memoryRideFileStore();
    finishedRide(b, "b1", NEXT_DAY);
    await new RideSync(b).sync(server);
    expect((await listRides(b)).length).toBe(2);
    expect(server.rows.size).toBe(2);
  });

  it("two identical Rides the same day are both kept and flagged as a possible duplicate", async () => {
    const store = memoryRideFileStore();
    finishedRide(store, "r1", MORNING);
    finishedRide(store, "r2", EVENING);
    const rides = await listRides(store);
    expect(rides).toHaveLength(2);
    expect(rides.every((r) => r.possibleDuplicateOf?.length === 1)).toBe(true);
  });
});
