import { expect, it } from "vitest";
import {
  createRidesModule,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

const ridden = (files: ReturnType<typeof memoryRideFileStore>, id: string) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 10; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
};

it("1447-S6 a refusal stored in a sync survives a later Ride's push throwing", async () => {
  const files = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  ridden(files, "A");
  ridden(files, "B");
  const lines = (await files.read("A")).length;
  const first = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async (r) => {
        if (r.id === "A") return { refused: "reason" };
        throw new Error("network");
      },
      remove: async () => {},
    },
  });
  await first.finish("A");
  await first.finish("B");
  await first.sync().catch(() => undefined);
  const sent: string[] = [];
  const second = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async (r) => {
        sent.push(r.id);
        return 1;
      },
      remove: async () => {},
    },
  });
  await second.sync().catch(() => undefined);
  expect(lines).toBeGreaterThan(0);
  expect(sent).not.toContain("A");
  expect(await device.outbox.load("rides.refused")).toEqual([
    { id: '["A","reason"]', failures: lines, lastTriedAt: 0 },
  ]);
});
