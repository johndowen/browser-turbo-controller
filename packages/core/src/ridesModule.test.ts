// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
import { expect, it } from "vitest";
import {
  fakeRideServer,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "./index.js";
import type { RideUpload } from "./rideSync.js";

const mod = await import("./ridesModule.js").catch(() => undefined);

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };

function crc16(bytes: number[]): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

function fit(
  serial: number,
  seconds: number,
  power = 200,
  offset = 0,
): Uint8Array {
  const START = BASE + offset;
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
    );
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

const setup = () => {
  const files = memoryRideFileStore();
  const server = fakeRideServer();
  const create = mod?.createRidesModule;
  if (!create) throw new Error("the Rides module is missing");
  const rides = create({
    files,
    device: memoryDeviceStore(),
    server,
  });
  return { files, server, rides };
};

const record = (files: ReturnType<typeof memoryRideFileStore>, id: string) => {
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Sweet",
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
  for (let i = 0; i < 30; i++) {
    now += 1000;
    result.ride.tick();
  }
  result.ride.finish();
};

it("948-S1 a finished Ride is listed, opens with its Ride File and has not reached the account", async () => {
  const { files, server, rides } = setup();
  record(files, "r1");
  await rides.finish("r1");
  expect((await rides.list()).map((r) => r.id)).toEqual(["r1"]);
  expect((await rides.open("r1"))?.lines).toEqual(await files.read("r1"));
  expect(await rides.reachedAccount("r1")).toBe(false);
  expect(server.rows.size).toBe(0);
});

it("948-S2 a finished Ride has reached the account after the module syncs", async () => {
  const { files, server, rides } = setup();
  record(files, "r1");
  await rides.finish("r1");
  await rides.sync();
  expect(await rides.reachedAccount("r1")).toBe(true);
  expect([...server.rows.keys()]).toEqual(["r1"]);
  expect(server.files.get("r1")).toEqual(await files.read("r1"));
});

it("948-S3 a synced Ride deleted through the module is gone from the list and the server after sync", async () => {
  const { files, server, rides } = setup();
  record(files, "r1");
  await rides.finish("r1");
  await rides.sync();
  await rides.delete("r1");
  await rides.sync();
  expect(await rides.list()).toEqual([]);
  expect(server.rows.size).toBe(0);
});

it("948-S4 an imported FIT file is listed with source fit", async () => {
  const { rides } = setup();
  const results = await rides.importFit(
    [{ name: "a.fit", bytes: fit(1, 600) }],
    THRESHOLDS,
  );
  expect(results.map((r) => r.status)).toEqual(["imported"]);
  const listed = await rides.list();
  expect(listed.map((r) => r.source)).toEqual(["fit"]);
});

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
