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
  const held = (await device.load("rides"))[0];
  if (!held) throw new Error("no ride held");
  const { summary: _summary, ...bare } = held;
  await device.save("rides", [bare]);
  await rides.sync();
  expect(uploads).toEqual(["a", "a", "a"]);
  files.file("a").append((await files.read("a")).at(-1) ?? "");
  await rides.sync();
  expect(uploads).toEqual(["a", "a", "a", "a"]);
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
