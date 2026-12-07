import { expect, it } from "vitest";
import {
  createRidesModule,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideRecordInfo,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

const accountFake = () => {
  const rows = new Map<string, { info: RideRecordInfo; lines: string[] }>();
  const uploads: RideUpload[] = [];
  let version = 0;
  return {
    rows,
    uploads,
    client: {
      list: async () => [...rows.values()].map((r) => r.info),
      download: async (id: string) => rows.get(id)?.lines ?? null,
      upload: async (r: RideUpload) => {
        uploads.push(r);
        const { lines, ...info } = r;
        version++;
        rows.set(r.id, { info: { ...info, version }, lines: [...lines] });
        return version;
      },
      remove: async () => {},
    },
  };
};

const rideOn = (files: ReturnType<typeof memoryRideFileStore>) => {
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
};

const setup = async () => {
  const account = accountFake();
  const files = memoryRideFileStore();
  rideOn(files);
  const lines = await files.read("r1");
  // The account holds the Ride from before summaries existed.
  account.rows.set("r1", {
    info: {
      id: "r1",
      startedAt: 1_700_000_000_000,
      durationSeconds: 30,
      load: null,
      source: "recorded",
      name: "Sweet",
      version: 1,
    },
    lines: [...lines],
  });
  const device = createRidesModule({
    files,
    device: memoryDeviceStore(),
    records: account.client,
  });
  return { account, device };
};

it("1035-S1 a device holding the file saves the missing summary once", async () => {
  const { account, device } = await setup();
  await device.sync();
  const saved = () => account.uploads.filter((u) => u.summary);
  expect(saved().length).toBe(1);
  expect(saved()[0]?.summary?.powerGraph.length).toBeGreaterThan(0);
  expect(account.rows.get("r1")?.info.summary?.name).toBe("Sweet");
  const total = account.uploads.length;
  await device.sync();
  expect(saved().length).toBe(1);
  expect(account.uploads.length).toBe(total);
});

it("1035-S2 a second device lists the Ride with its summary", async () => {
  const { account, device } = await setup();
  await device.sync();
  const second = createRidesModule({
    files: memoryRideFileStore(),
    device: memoryDeviceStore(),
    records: account.client,
  });
  await second.sync();
  const listed = (await second.list()).find((r) => r.id === "r1");
  expect(listed?.summary?.name).toBe("Sweet");
  expect(listed?.summary?.powerGraph.length).toBeGreaterThan(0);
});
