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

it("1414-S1 an account Ride opens with no lines and no download, and a waiting Ride gives its stored lines", async () => {
  const files = memoryRideFileStore();
  const asked: string[] = [];
  const device = memoryDeviceStore<RideUpload>();
  await device.save("rides", [
    {
      id: "acct",
      startedAt: 1,
      durationSeconds: 60,
      load: null,
      source: "recorded",
      name: "Sweet",
      lines: [],
    },
  ]);
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () => [
        {
          id: "acct",
          startedAt: 1,
          durationSeconds: 60,
          load: null,
          source: "recorded",
          name: "Sweet",
          version: 1,
        },
      ],
      download: async (id) => {
        asked.push(id);
        return ["x"];
      },
      upload: async () => {
        throw new Error("offline");
      },
      remove: async () => {},
    },
  });
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("waiting"),
    id: "waiting",
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  await rides.finish("waiting");
  const stored = await files.read("waiting");
  const account = await rides.open("acct");
  expect(account?.lines ?? []).toEqual([]);
  expect(asked).toEqual([]);
  expect(await files.read("acct")).toEqual([]);
  expect((await rides.open("waiting"))?.lines).toEqual(stored);
  expect(await files.read("waiting")).toEqual(stored);
});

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

it("1447-S5 a Ride uploaded with fewer lines than its file holds reports waiting until it is uploaded again", async () => {
  const files = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () => [],
      download: async () => null,
      upload: async () => 1,
      remove: async () => {},
    },
  });
  ridden(files, "r1");
  await rides.finish("r1");
  await rides.sync();
  expect(await rides.state("r1")).toEqual({ kind: "saved" });
  files.file("r1").append(JSON.stringify({ t: 1, extra: true }));
  const first = await rides.state("r1");
  await rides.finish("r1");
  await rides.sync();
  expect(first).toEqual({ kind: "waiting" });
  expect(await rides.state("r1")).toEqual({ kind: "saved" });
});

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
  expect(await second.state("A")).toEqual({
    kind: "refused",
    reason: "reason",
  });
});
