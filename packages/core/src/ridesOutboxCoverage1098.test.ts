import { expect, it } from "vitest";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";
import { createRidesModule } from "./ridesModule.js";

it("1098 the Rides module uploads a finished Ride file once and again only after the file changes", async () => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "a",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("a"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  const uploads: string[] = [];
  const info = {
    id: "a",
    startedAt: now,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: "a",
  };
  const device = memoryDeviceStore<RideUpload>();
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () =>
        uploads.length > 0 ? [{ ...info, version: uploads.length }] : [],
      download: async () => null,
      upload: async (ride) => {
        uploads.push(ride.id);
        return uploads.length;
      },
      remove: async () => {},
    },
  });
  await rides.sync();
  await rides.sync();
  expect(uploads).toEqual(["a"]);
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
  await device.outbox.save("rides.uploaded", []);
  await rides.sync();
  expect(uploads).toEqual(["a"]);
  files.file("a").append((await files.read("a")).at(-1) ?? "");
  await rides.sync();
  expect(uploads).toEqual(["a", "a"]);
});

it("1098 a Ride whose upload failed stays in the outbox and uploads on the next sync", async () => {
  const files = memoryRideFileStore();
  files.file("b").append('{"type":"x"}');
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.uploads", [
    { id: "b", failures: 0, lastTriedAt: 0 },
  ]);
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
  await rides.sync();
  expect(await device.outbox.load("rides.uploads")).toEqual([
    { id: "b", failures: 0, lastTriedAt: 0 },
  ]);
});

const recordRide = (
  files: ReturnType<typeof memoryRideFileStore>,
  id: string,
) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: id,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file(id),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
};

const refusalWorld = async () => {
  const files = memoryRideFileStore();
  recordRide(files, "A");
  recordRide(files, "B");
  const puts: string[] = [];
  const held = new Map<string, number>();
  const records = {
    list: async () =>
      [...held].map(([id, version]) => ({
        id,
        startedAt: 1,
        durationSeconds: 1,
        load: null,
        source: "recorded",
        name: id,
        version,
      })),
    download: async () => null,
    upload: async (ride: RideUpload) => {
      puts.push(ride.id);
      if (ride.id === "A") return { refused: "Bad Ride." };
      held.set(ride.id, 1);
      return 1;
    },
    remove: async () => {},
  };
  const device = memoryDeviceStore<RideUpload>();
  const open = () => createRidesModule({ files, device, records });
  return { files, puts, device, open };
};

it("787-S1 a refused Ride is not counted as reached the account and does not stop another Ride", async () => {
  const w = await refusalWorld();
  const rides = w.open();
  await rides.sync();
  expect(await rides.reachedAccount("A")).toBe(false);
  expect(await rides.reachedAccount("B")).toBe(true);
  const ledger = await w.device.outbox.load("rides.uploaded");
  expect(ledger.map((e) => e.id)).toEqual(["B"]);
  const times = await w.device.outbox.load("rides.uploadedAt");
  expect(times.map((e) => e.id)).not.toContain("A");
});

it("787-S2 a refusal survives a reload, is not retried and leaves the Ride lines alone", async () => {
  const w = await refusalWorld();
  await w.open().sync();
  const before = [...(await w.files.read("A"))];
  const putsBefore = w.puts.filter((id) => id === "A").length;
  const again = w.open();
  await again.sync();
  await again.sync();
  expect(await w.device.outbox.load("rides.refused")).toEqual([
    { id: '["A","Bad Ride."]', failures: before.length, lastTriedAt: 0 },
  ]);
  expect(w.puts.filter((id) => id === "A").length).toBe(putsBefore);
  expect([...(await w.files.read("A"))]).toEqual(before);
});

const resendWorld = async (listAnswer: "marked" | "empty") => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "R",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("R"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  const reads: string[] = [];
  const uploads: { id: string; lines: readonly string[] }[] = [];
  const info = {
    id: "R",
    startedAt: now,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: "R",
    version: 1,
    fileMissing: true,
  };
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore<RideUpload>(),
    records: {
      changes: async () => {
        reads.push("changes");
        return { rides: [info], deleted: [], cursor: 1, full: false };
      },
      list: async () => {
        reads.push("list");
        return listAnswer === "marked" ? [info] : [];
      },
      download: async () => null,
      upload: async (ride) => {
        uploads.push({ id: ride.id, lines: ride.lines });
        return 2;
      },
      remove: async () => {},
    },
  });
  await rides.sync();
  reads.length = 0;
  uploads.length = 0;
  return { rides, reads, uploads, files };
};

it("1624-S1 a second sync reads the Ride list once, from changes only", async () => {
  const { rides, reads } = await resendWorld("marked");
  await rides.sync();
  expect(reads).toEqual(["changes"]);
});
