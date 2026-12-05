import { describe, expect, it } from "vitest";
import {
  listRides,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "./index.js";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function record(store: ReturnType<typeof memoryRideFileStore>, id?: string) {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const probe = store.file(id ?? "pending");
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: probe,
    ...(id ? { id } : {}),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
  return result.ride;
}

describe("947 a recorded Ride has a GUID", () => {
  it("947-S1 recording starts with a GUID id and source recorded", () => {
    const ride = record(memoryRideFileStore());
    expect(ride.id).toMatch(GUID);
    expect(ride.source).toBe("recorded");
  });

  it("947-S2 listing keeps the old id beside a new GUID Ride", async () => {
    const store = memoryRideFileStore();
    record(store, "r1");
    const fresh = record(store, "4b1f0a3e-6c1d-4a58-9a52-0d7f3b6f2c11");
    const ids = (await listRides(store)).map((r) => r.id);
    expect(ids).toContain("r1");
    expect(ids).toContain(fresh.id);
    expect(fresh.id).toMatch(GUID);
  });
});
