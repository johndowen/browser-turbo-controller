import { expect, it } from "vitest";
import {
  createRidesModule,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

it("1034-S2 a finished Ride is pushed to the account with the summary worked out from its file", async () => {
  const files = memoryRideFileStore();
  const pushed: RideUpload[] = [];
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore(),
    records: {
      list: async () => [],
      download: async () => null,
      upload: async (r) => {
        pushed.push(r);
        return 1;
      },
      remove: async () => {},
    },
  });
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("r1"),
    id: "r1",
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
  await rides.finish("r1");
  await rides.sync();
  const summary = pushed[0]?.summary;
  expect(summary?.name).toBe("Sweet");
  expect(summary?.durationSeconds).toBe(pushed[0]?.durationSeconds);
  expect(summary?.powerGraph.length).toBeGreaterThan(0);
  expect(summary?.powerGraph.length).toBeLessThanOrEqual(48);
});
