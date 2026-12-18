// biome-ignore-all lint/suspicious/noFocusedTests: `fit` is the FIT file test helper
import { analyseRide, memoryRideFileStore } from "@turbo/core";
import { expect, it } from "vitest";

const mod = await import("./waitingRides.js").catch(() => undefined);
const { openRide } = await import("./openAccountRide.js");

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round(
  (new Date(2026, 10, 1, 8).getTime() - FIT_EPOCH_MS) / 1000,
);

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

const indoorLines = (name: string) => [
  JSON.stringify({
    type: "ride-start",
    ts: 0,
    name,
    text: "",
    ftp: 200,
    steps: [],
    heartRateStrap: false,
  }),
  JSON.stringify({ type: "pedal", ts: 500 }),
  JSON.stringify({
    type: "sample",
    ts: 1000,
    power: 120,
    heartRate: null,
    cadence: null,
    target: 0,
    adjustment: 0,
  }),
  JSON.stringify({ type: "finish", ts: 2000 }),
];

const waitingStore = async () => {
  const store = memoryRideFileStore();
  for (const l of indoorLines("Waiting ride")) await store.file("w").append(l);
  return store;
};

it("1464-S1 waitingRidesFrom lists the device's Rides and reads a waiting Ride's lines only", async () => {
  const store = await waitingStore();
  const waiting = mod?.waitingRidesFrom(store);
  const list = await waiting?.list();
  expect(list?.map((r) => [r.id, r.name])).toEqual([["w", "Waiting ride"]]);
  expect(await waiting?.lines("w")).toEqual(await store.read("w"));
  expect(await waiting?.lines("u")).toBeNull();
});

it("1464-S2 openRide opens an account Ride from the account and a waiting Ride from the reader", async () => {
  const store = await waitingStore();
  const asked: string[] = [];
  const reader = {
    list: async () => [],
    lines: async (id: string) => {
      asked.push(id);
      return id === "w" ? store.read("w") : null;
    },
  };
  const loadRide = async () => ({
    kind: "found" as const,
    analysis: analyseRide(indoorLines("Uploaded ride")),
    hasPower: true,
  });
  const uploaded = await openRide(reader, "u", loadRide, true);
  expect(uploaded.analysis.name).toBe("Uploaded ride");
  expect(asked).not.toContain("u");
  const waiting = await openRide(reader, "w", loadRide, false);
  expect(waiting.analysis.name).toBe("Waiting ride");
  await expect(openRide(reader, "x", loadRide, false)).rejects.toThrow(
    "The Ride could not be loaded.",
  );
});

it("1464-S3 rideCommandsFrom enters a Load and deletes an Outdoor Ride, and the reader follows", async () => {
  const store = memoryRideFileStore();
  await mod
    ?.rideCommandsFrom(store)
    .importFit([{ name: "a.fit", bytes: fit(1, 3600) }], {});
  const id = (await store.ids())[0] ?? "";
  const commands = mod?.rideCommandsFrom(store);
  const waiting = mod?.waitingRidesFrom(store);
  expect(
    await commands?.enterLoad(id, 120, { ftp: 250, thresholdHeartRate: 170 }),
  ).toEqual({ ok: true });
  expect((await waiting?.list())?.[0]).toMatchObject({
    id,
    loadSource: "entered",
  });
  expect(await commands?.deleteOutdoorRide(id)).toEqual({ ok: true });
  expect(await waiting?.list()).toEqual([]);
});
