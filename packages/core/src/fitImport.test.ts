// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for importing an Outdoor Ride: FIT bytes in, Outdoor Ride out.
// The FIT files are generated here, so each case controls exactly what it holds.
import { describe, expect, it } from "vitest";
import { importFit } from "./index.js";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const START = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };

function crc16(bytes: number[], crc = 0): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  for (const byte of bytes) {
    let tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[byte & 0xf]!;
    tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[(byte >> 4) & 0xf]!;
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

interface Rec {
  t: number;
  power?: number;
  hr?: number;
  cadence?: number;
  speed?: number;
  distance?: number;
}
interface Opts {
  serial?: number | null;
  created?: number;
  /** Seconds offsets of the records (default 0..n-1). */
  records: Rec[];
}

/** A FIT file with a file_id and one record message per Rec; absent fields are written as invalid. */
function fit({ serial = 12345, created = START, records }: Opts): Uint8Array {
  const body: number[] = [];
  // file_id: type(0 u8), serial(3 u32z), time_created(4 u32)
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial ?? 0, 4), ...le(created, 4));
  // record: timestamp(253 u32), hr(3), cadence(4), distance(5 u32), speed(6 u16), power(7 u16)
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    6,
    253,
    4,
    0x86,
    3,
    1,
    2,
    4,
    1,
    2,
    5,
    4,
    0x86,
    6,
    2,
    0x84,
    7,
    2,
    0x84,
  );
  for (const r of records) {
    body.push(1, ...le(START + r.t, 4), r.hr ?? 0xff, r.cadence ?? 0xff);
    body.push(
      ...le(r.distance === undefined ? 0xffffffff : r.distance * 100, 4),
    );
    body.push(
      ...le(r.speed === undefined ? 0xffff : r.speed * 1000, 2),
      ...le(r.power ?? 0xffff, 2),
    );
  }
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

const ride = (n: number, make: (t: number) => Omit<Rec, "t">): Rec[] =>
  Array.from({ length: n }, (_, t) => ({ t, ...make(t) }));
const imported = (bytes: Uint8Array, thresholds = THRESHOLDS) => {
  const r = importFit(bytes, thresholds);
  if (!r.ok) throw new Error(r.reason);
  return r.ride;
};

describe("importFit Load and method", () => {
  it("uses power when the file has power: an hour at FTP is Load 100", () => {
    const r = imported(
      fit({ records: ride(3600, () => ({ power: 200, hr: 120 })) }),
    );
    expect(r.load.method).toBe("power");
    expect(r.load.load).toBeCloseTo(100, 6);
    expect(r.load).toMatchObject({ ftp: 200, thresholdHeartRate: 170 });
  });

  it("estimates from heart rate when there is heart rate only", () => {
    const r = imported(fit({ records: ride(3600, () => ({ hr: 85 })) }));
    expect(r.load.method).toBe("heart rate");
    expect(r.load.load).toBeCloseTo(25, 6);
  });

  it("prefers power when the file has both", () => {
    const r = imported(
      fit({ records: ride(3600, () => ({ power: 100, hr: 170 })) }),
    );
    expect(r.load.method).toBe("power");
    expect(r.load.load).toBeCloseTo(25, 6);
  });

  it("has no Load when the file has neither", () => {
    const r = imported(fit({ records: ride(600, () => ({ speed: 8 })) }));
    expect(r.load).toMatchObject({ method: "none", load: 0 });
  });

  it("a later FTP or Threshold Heart Rate change does not alter a Load already calculated", () => {
    const thresholds = { ftp: 200, thresholdHeartRate: 170 };
    const r = imported(
      fit({ records: ride(3600, () => ({ power: 200 })) }),
      thresholds,
    );
    const before = JSON.stringify(r.load);
    thresholds.ftp = 400;
    thresholds.thresholdHeartRate = 100;
    expect(JSON.stringify(r.load)).toBe(before);
    expect(r.load.load).toBeCloseTo(100, 6);
  });
});

describe("importFit samples and summary", () => {
  it("keeps power, heart rate, cadence, speed and distance per second", () => {
    const r = imported(
      fit({
        records: ride(60, (t) => ({
          power: 150,
          hr: 130,
          cadence: 85,
          speed: 7,
          distance: t * 7,
        })),
      }),
    );
    expect(r.samples).toHaveLength(60);
    expect(r.samples[10]).toEqual({
      ts: FIT_EPOCH_MS + (START + 10) * 1000,
      power: 150,
      heartRate: 130,
      cadence: 85,
      speed: 7,
      distance: 70,
    });
    expect(r.startedAt).toBe(FIT_EPOCH_MS + START * 1000);
    expect(r.summary).toMatchObject({
      durationSeconds: 60,
      elapsedSeconds: 60,
      averagePower: 150,
      averageHeartRate: 130,
      averageCadence: 85,
      maxPower: 150,
      distanceMeters: 413,
    });
  });

  it("leaves a sensor dropout null and out of the Load rather than counting zero", () => {
    const records = ride(3600, (t) =>
      t >= 1800 && t < 2400 ? { hr: 120 } : { power: 200, hr: 120 },
    );
    const r = imported(fit({ records }));
    expect(r.samples[2000]!.power).toBeNull();
    expect(r.summary.averagePower).toBe(200);
    expect(r.load.method).toBe("power");
  });

  it("fills smart recording gaps to one sample per second", () => {
    const r = imported(
      fit({
        records: [0, 4, 8].map((t) => ({
          t,
          power: 100 + t,
          distance: t * 10,
        })),
      }),
    );
    expect(r.samples.map((s) => s.power)).toEqual([
      100, 100, 100, 100, 104, 104, 104, 104, 108,
    ]);
    expect(r.samples[2]!.distance).toBe(20);
  });

  it("does not invent samples or moving time across a long pause", () => {
    const records = [
      ...ride(60, () => ({ power: 200 })),
      ...ride(60, () => ({ power: 200 })).map((x) => ({ ...x, t: x.t + 1860 })),
    ];
    const r = imported(fit({ records }));
    expect(r.samples).toHaveLength(120);
    expect(r.summary.durationSeconds).toBe(120);
    expect(r.summary.elapsedSeconds).toBe(1920);
  });

  it("ignores duplicate records for the same second and unordered records", () => {
    const r = imported(
      fit({
        records: [
          { t: 2, power: 3 },
          { t: 0, power: 1 },
          { t: 1, power: 2 },
          { t: 1, power: 9 },
        ],
      }),
    );
    expect(r.samples.map((s) => s.power)).toEqual([1, 9, 3]);
  });
});

describe("importFit rejects bad files with a reason", () => {
  const reason = (bytes: Uint8Array) => {
    const r = importFit(bytes, THRESHOLDS);
    if (r.ok) throw new Error("expected a rejection");
    return r.reason;
  };
  const good = () => fit({ records: ride(30, () => ({ power: 100 })) });

  it("rejects an empty file", () =>
    expect(reason(new Uint8Array())).toMatch(/empty/i));
  it("rejects a file that is not FIT", () => {
    expect(
      reason(
        Uint8Array.from(
          Array.from("this is a gpx file, not a fit file", (c) =>
            c.charCodeAt(0),
          ),
        ),
      ),
    ).toMatch(/not a FIT/i);
    expect(reason(Uint8Array.from([1, 2, 3]))).toMatch(/not a FIT/i);
  });
  it("rejects a truncated file", () => {
    expect(reason(good().slice(0, 100))).toMatch(/truncated/i);
    expect(reason(good().slice(0, 8))).toMatch(/not a FIT|truncated/i);
  });
  it("rejects a damaged file", () => {
    const bytes = good();
    bytes[60] = bytes[60]! ^ 0xff;
    expect(reason(bytes)).toMatch(/damaged/i);
  });
  it("rejects a file with no records", () =>
    expect(reason(fit({ records: [] }))).toMatch(/no ride records/i));
  it("never throws on arbitrary bytes", () => {
    const base = good();
    for (let i = 0; i < base.length; i += 7) {
      const cut = base.slice(0, i);
      expect(() => importFit(cut, THRESHOLDS)).not.toThrow();
    }
  });
});

describe("importFit identity", () => {
  const records = () => ride(30, () => ({ power: 100 }));
  const identity = (o: Parameters<typeof fit>[0]) => imported(fit(o)).identity;

  it("is stable for the same file", () => {
    const bytes = fit({ records: records() });
    expect(imported(bytes).identity).toBe(imported(bytes).identity);
  });
  it("differs by start time", () => {
    const later = records().map((r) => ({ ...r, t: r.t + 3600 }));
    expect(identity({ records: later })).not.toBe(
      identity({ records: records() }),
    );
  });
  it("differs by device serial number", () => {
    expect(identity({ serial: 1, records: records() })).not.toBe(
      identity({ serial: 2, records: records() }),
    );
  });
  it("falls back to the file id (creation time) without a serial number", () => {
    expect(
      identity({ serial: null, created: START, records: records() }),
    ).not.toBe(
      identity({ serial: null, created: START + 5, records: records() }),
    );
  });
});
