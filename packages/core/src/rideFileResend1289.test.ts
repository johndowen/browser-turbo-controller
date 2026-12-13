import { expect, it } from "vitest";
import {
  createRidesModule,
  listRides,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideRecordInfo,
  type RideUpload,
  simulatedTurbo,
} from "./index.js";

const ride = async () => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("R"),
    id: "R",
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
  return files;
};

const world = async (missing: () => boolean, failUpload = () => false) => {
  const files = await ride();
  const lines = await files.read("R");
  const uploads: RideUpload[] = [];
  const device = memoryDeviceStore<RideUpload>();
  const info = (): RideRecordInfo => ({
    id: "R",
    startedAt: 1,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: "Sweet",
    version: 1,
    ...(missing() ? { fileMissing: true } : {}),
  });
  const rides = createRidesModule({
    files,
    device,
    records: {
      list: async () => [info()],
      download: async () => null,
      upload: async (r) => {
        if (failUpload()) throw new Error("503");
        uploads.push(r);
        return 2;
      },
      remove: async () => {},
    },
  });
  await rides.finish("R");
  await rides.sync();
  uploads.length = 0;
  return { files, lines, uploads, rides };
};

it("1289-S1 a Ride whose account Ride File is missing is sent again with its lines and summary", async () => {
  const w = await world(() => true);
  await w.rides.sync();
  expect(w.uploads).toHaveLength(1);
  expect(w.uploads[0]?.lines).toEqual(w.lines);
  const [expected] = await listRides({
    ids: async () => ["R"],
    read: async () => w.lines,
    file: w.files.file,
  });
  if (!expected) throw new Error("no summary");
  const { id: _id, ...summary } = expected;
  expect(w.uploads[0]?.summary).toEqual(summary);
  expect(w.uploads[0]?.summary?.powerGraph.length).toBeGreaterThan(0);
  expect(await w.files.read("R")).toEqual(w.lines);
});

it("1289-S5 a Ride the account no longer reports missing is not sent again", async () => {
  let missing = true;
  const w = await world(() => missing);
  await w.rides.sync();
  expect(w.uploads).toHaveLength(1);
  missing = false;
  w.uploads.length = 0;
  await w.rides.sync();
  await w.rides.sync();
  expect(w.uploads).toHaveLength(0);
  expect(await w.files.read("R")).toEqual(w.lines);
});

it("1289-S6 a failed resend leaves the lines and the next sync sends again", async () => {
  let fail = false;
  const w = await world(
    () => true,
    () => fail,
  );
  fail = true;
  await w.rides.sync();
  expect(await w.files.read("R")).toEqual(w.lines);
  fail = false;
  await w.rides.sync();
  expect(w.uploads).toHaveLength(1);
  expect(w.uploads[0]?.lines).toEqual(w.lines);
});

it("1289-S7 a missing mark for a Ride the device has no lines for sends nothing", async () => {
  const uploads: RideUpload[] = [];
  const files = memoryRideFileStore();
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore<RideUpload>(),
    records: {
      list: async () => [
        {
          id: "Q",
          startedAt: 1,
          durationSeconds: 1,
          load: null,
          source: "recorded",
          name: "Q",
          version: 1,
          fileMissing: true,
        },
      ],
      download: async () => null,
      upload: async (r) => {
        uploads.push(r);
        return 1;
      },
      remove: async () => {},
    },
  });
  await rides.sync();
  expect(uploads).toHaveLength(0);
  expect(await files.ids()).not.toContain("Q");
});

it("1289-S12 a Ride confirmed with its file present is not sent in two syncs", async () => {
  const w = await world(() => false);
  await w.rides.sync();
  await w.rides.sync();
  expect(w.uploads).toHaveLength(0);
});

it("1289-S13 with every records call failing the device keeps its lines and finishing waits on nothing", async () => {
  const files = await ride();
  const lines = await files.read("R");
  const reject = async () => {
    throw new Error("offline");
  };
  const rides = createRidesModule({
    files,
    device: memoryDeviceStore<RideUpload>(),
    records: {
      list: reject,
      download: reject,
      upload: reject,
      remove: reject,
    },
  });
  await rides.finish("R");
  await rides.sync().catch(() => undefined);
  expect(await files.read("R")).toEqual(lines);
});
