import { expect, it } from "vitest";
import { memoryDeviceStore, memoryRideFileStore } from "./index.js";
import type { RideUpload } from "./rideSync.js";

const mod = await import("./ridesModule.js").catch(() => undefined);

it("982 the Rides module keeps its sync position beside the device's Rides", async () => {
  expect(mod).toBeDefined();
  const asked: (number | null)[] = [];
  const records = {
    list: async () => [],
    changes: async (since: number | null) => {
      asked.push(since);
      return { rides: [], deleted: [], cursor: 7, full: since === null };
    },
    download: async () => null,
    upload: async () => null,
    remove: async () => {},
  };
  const device = memoryDeviceStore<RideUpload>();
  const make = () =>
    mod?.createRidesModule({
      files: memoryRideFileStore(),
      device,
      records,
    });
  await make()?.sync();
  await make()?.sync();
  expect(asked).toEqual([null, 7]);
});
