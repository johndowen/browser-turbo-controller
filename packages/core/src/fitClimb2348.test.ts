import { describe, expect, it } from "vitest";
import {
  importFit,
  importFitFiles,
  listRides,
  memoryRideFileStore,
} from "./index.js";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const START = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };

const table = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
  0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];
const crc16 = (bytes: number[]) => {
  let crc = 0;
  for (const byte of bytes) {
    crc =
      ((crc >> 4) & 0x0fff) ^
      (table[crc & 0xf] ?? 0) ^
      (table[byte & 0xf] ?? 0);
    crc =
      ((crc >> 4) & 0x0fff) ^
      (table[crc & 0xf] ?? 0) ^
      (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
};
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);
const raw = (metres: number) => Math.round((metres + 500) * 5);

interface Height {
  readonly field2?: number;
  readonly field78?: number;
}

function fitFile(heights: readonly (Height | null)[]): Uint8Array {
  const has2 = heights.some((h) => h?.field2 !== undefined);
  const has78 = heights.some((h) => h?.field78 !== undefined);
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(12345, 4), ...le(START, 4));
  body.push(0x41, 0, 0, 20, 0, 2 + (has2 ? 1 : 0) + (has78 ? 1 : 0));
  body.push(253, 4, 0x86, 3, 1, 2);
  if (has2) body.push(2, 2, 0x84);
  if (has78) body.push(78, 4, 0x86);
  heights.forEach((h, t) => {
    body.push(1, ...le(START + t, 4), 120);
    if (has2)
      body.push(...le(h?.field2 === undefined ? 0xffff : raw(h.field2), 2));
    if (has78)
      body.push(
        ...le(h?.field78 === undefined ? 0xffffffff : raw(h.field78), 4),
      );
  });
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

const seconds = (make: (t: number) => Height | null) =>
  Array.from({ length: 61 }, (_, t) => make(t));
const climbing = fitFile(seconds((t) => ({ field2: 100 + t })));
const noHeight = fitFile(seconds(() => null));
const summaryOf = (bytes: Uint8Array) => {
  const r = importFit(bytes, THRESHOLDS);
  if (!r.ok) throw new Error(r.reason);
  return r.ride.summary;
};

describe("2348-S1 importFit works out the metres climbed", () => {
  it("2348-S1 a steady climb of 60 metres is 60", () => {
    expect(summaryOf(climbing).climbMeters).toBe(60);
  });
  it("2348-S1 sensor noise of 2 metres is 0", () => {
    const wobble = [100, 101, 102, 101] as const;
    expect(
      summaryOf(fitFile(seconds((t) => ({ field2: wobble[t % 4] ?? 100 }))))
        .climbMeters,
    ).toBe(0);
  });
  it("2348-S1 two climbs of 10 metres with a descent between are 20", () => {
    const h = (t: number) =>
      t <= 10
        ? 100 + t
        : t <= 20
          ? 110 - (t - 10)
          : t <= 30
            ? 100 + (t - 20)
            : 110;
    expect(
      summaryOf(fitFile(seconds((t) => ({ field2: h(t) })))).climbMeters,
    ).toBe(20);
  });
  it("2348-S1 enhanced altitude wins over altitude", () => {
    expect(
      summaryOf(fitFile(seconds((t) => ({ field2: 0, field78: 100 + t }))))
        .climbMeters,
    ).toBe(60);
  });
  it("2348-S1 a file with no height has no climbMeters", () => {
    expect("climbMeters" in summaryOf(noHeight)).toBe(false);
  });
});

describe("2348-S2 the list carries the climb of an outdoor Ride", () => {
  const listed = async (bytes: Uint8Array, indoor?: boolean) => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes, ...(indoor ? { indoor } : {}) }],
      THRESHOLDS,
      store,
    );
    return listRides(store);
  };
  it("2348-S2 an outdoor Ride lists 60 metres, an indoor one and a no-height one none", async () => {
    const outdoor = await listed(climbing);
    expect(outdoor).toHaveLength(1);
    expect(outdoor[0]).toMatchObject({ climbMeters: 60, outdoor: true });
    const indoor = await listed(climbing, true);
    expect(indoor).toHaveLength(1);
    expect(indoor[0]?.outdoor).toBe(false);
    expect("climbMeters" in (indoor[0] ?? {})).toBe(false);
    const flat = await listed(noHeight);
    expect(flat).toHaveLength(1);
    expect("climbMeters" in (flat[0] ?? {})).toBe(false);
  });
});
