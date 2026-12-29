// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  importFit,
  importFitFiles,
  memoryRideFileStore,
  type OutdoorRide,
  outdoorRideId,
  readOutdoorRide,
} from "./index.js";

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
  pos?: readonly [lat: number, lng: number] | null;
}
interface Opts {
  serial?: number | null;
  created?: number;
  records: Rec[];
}

function fit({ serial = 12345, created = START, records }: Opts): Uint8Array {
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial ?? 0, 4), ...le(created, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    8,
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
    0,
    4,
    0x85,
    1,
    4,
    0x85,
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
    const semi = (deg: number) =>
      le(Math.round((deg * 2 ** 31) / 180) >>> 0, 4);
    body.push(
      ...(r.pos ? semi(r.pos[0]) : le(0x7fffffff, 4)),
      ...(r.pos ? semi(r.pos[1]) : le(0x7fffffff, 4)),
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

describe("importFit route", () => {
  const A: [number, number] = [51.5, -0.1];
  const B: [number, number] = [51.50001, -0.10002];
  const C: [number, number] = [51.50002, -0.10004];
  const P = [A, B, C];
  const at = (p: [number, number]) => ({ lat: p[0], lng: p[1] });
  const hasPos = (s: object | undefined) =>
    Object.keys(s ?? {}).some((k) => k === "lat" || k === "lng");
  const routeFit = () =>
    fit({
      records: P.map((pos, t) => ({
        t,
        power: 100,
        hr: 120,
        cadence: 80,
        speed: 5,
        distance: t * 5,
        pos,
      })),
    });

  it("2135-S1 each sample carries its position in degrees to 6 decimals", () => {
    const samples = imported(routeFit()).samples;
    expect(samples.map((s) => [s.lat, s.lng])).toEqual(P);
    expect(samples[1]).toMatchObject({
      power: 100,
      heartRate: 120,
      cadence: 80,
      speed: 5,
      distance: 5,
    });
  });

  it("2135-S2 records without a position leave gaps; no position at all adds no keys; smart-recording fills copy the earlier position", () => {
    const gap = imported(
      fit({
        records: [0, 1, 2, 3, 4].map((t) => ({
          t,
          power: 100,
          pos: t === 1 || t === 2 ? null : (P[t % 3] ?? A),
        })),
      }),
    ).samples;
    expect(hasPos(gap[1])).toBe(false);
    expect(hasPos(gap[2])).toBe(false);
    expect(gap[0]).toMatchObject(at(A));
    expect(gap[3]).toMatchObject(at(A));
    expect(gap[4]).toMatchObject(at(B));

    const none = imported(
      fit({ records: ride(3, () => ({ power: 100 })) }),
    ).samples;
    for (const s of none)
      expect(Object.keys(s)).toEqual([
        "ts",
        "power",
        "heartRate",
        "cadence",
        "speed",
        "distance",
      ]);

    const filled = imported(
      fit({
        records: [
          { t: 0, power: 100, pos: A },
          { t: 3, power: 100, pos: C },
        ],
      }),
    ).samples;
    expect(filled).toHaveLength(4);
    for (const i of [1, 2]) expect(filled[i]).toMatchObject(at(A));
  });

  it("2135-S3 the route travels in the stored outdoor-ride line", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles(
      [{ name: "route.fit", bytes: routeFit() }],
      THRESHOLDS,
      store,
    );
    expect(results).toEqual([{ name: "route.fit", status: "imported" }]);
    const [id, ...others] = await store.ids();
    expect(others).toHaveLength(0);
    expect(id?.startsWith("outdoor:")).toBe(true);
    const lines = (await store.read(id ?? "")).filter(
      (l) => JSON.parse(l).type === "outdoor-ride",
    );
    expect(lines).toHaveLength(1);
    const stored: { lat?: number; lng?: number }[] = JSON.parse(lines.join(""))
      .ride.samples;
    expect(stored.map((s) => [s.lat, s.lng])).toEqual(P);
  });
});

describe("2194-S1 importing again a Ride without a route adds the route", () => {
  const P: [number, number][] = [
    [51.5, -0.1],
    [51.50001, -0.10002],
    [51.50002, -0.10004],
  ];
  const recs = (withPos: boolean) =>
    [0, 1, 2].map((t) => ({
      t,
      power: 100,
      hr: 120,
      ...(withPos ? { pos: P[t] } : {}),
    }));
  const strip = (r: OutdoorRide | null | undefined) =>
    (r?.samples ?? []).map(({ lat: _a, lng: _b, ...rest }) => rest);

  it("2194-S1 the route is added once, then the file is a duplicate", async () => {
    const store = memoryRideFileStore();
    const plain = fit({ records: recs(false) });
    const routed = fit({ records: recs(true) });
    await importFitFiles([{ name: "a.fit", bytes: plain }], THRESHOLDS, store);
    const id = (await store.ids())[0] ?? "";
    const first = await store.read(id);
    const before = readOutdoorRide(first);
    const r = await importFitFiles(
      [{ name: "again.fit", bytes: routed }],
      THRESHOLDS,
      store,
    );
    expect(r).toEqual([{ name: "again.fit", status: "route-added" }]);
    expect(await store.ids()).toHaveLength(1);
    const lines = await store.read(id);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(first[0]);
    expect(JSON.parse(lines[1] ?? "").type).toBe("outdoor-route");
    const after = readOutdoorRide(lines);
    expect(after?.samples.map((s) => [s.lat, s.lng])).toEqual(P);
    expect(strip(after)).toEqual(strip(before));
    expect(after?.identity).toBe(before?.identity);
    expect(after?.summary).toEqual(before?.summary);
    expect(after?.load).toEqual(before?.load);
    const again = await importFitFiles(
      [{ name: "again.fit", bytes: routed }],
      THRESHOLDS,
      store,
    );
    expect(again).toEqual([
      { name: "again.fit", status: "duplicate", message: "Already imported" },
    ]);
    expect(await store.read(id)).toHaveLength(2);

    const fresh = memoryRideFileStore();
    await importFitFiles([{ name: "a.fit", bytes: routed }], THRESHOLDS, fresh);
    const fid = (await fresh.ids())[0] ?? "";
    const d = await importFitFiles(
      [{ name: "again.fit", bytes: routed }],
      THRESHOLDS,
      fresh,
    );
    expect(d).toEqual(again);
    expect(await fresh.read(fid)).toHaveLength(1);
  });
});

describe("2198-S1 importing again on a device that never held the Ride asks the account", () => {
  const recs = (withPos: boolean): Rec[] =>
    [0, 1, 2].map((t) => ({
      t,
      power: 100,
      hr: 120,
      ...(withPos
        ? { pos: [51.5 + t * 0.00001, -0.1 - t * 0.00002] as const }
        : {}),
    }));
  const run = async (withPos: boolean, answer: "added" | "held" | "absent") => {
    const bytes = fit({ records: recs(withPos) });
    const parsed = importFit(bytes, THRESHOLDS);
    if (!parsed.ok) throw new Error("not ok");
    const store = memoryRideFileStore();
    const calls: [string, string | null][] = [];
    const result = await importFitFiles(
      [{ name: "again.fit", bytes }],
      THRESHOLDS,
      store,
      undefined,
      async (id, line) => {
        calls.push([id, line]);
        return answer;
      },
    );
    return { parsed, store, calls, result };
  };
  it("2198-S1 an added route says route-added and holds nothing here", async () => {
    const { parsed, store, calls, result } = await run(true, "added");
    expect(result).toEqual([{ name: "again.fit", status: "route-added" }]);
    expect(await store.ids()).toEqual([]);
    expect(calls).toHaveLength(1);
    const [first] = calls;
    if (!first || first[1] === null) throw new Error("no route line sent");
    expect(first[0]).toBe(outdoorRideId(parsed.ride));
    expect(JSON.parse(first[1])).toEqual({
      type: "outdoor-route",
      ts: parsed.ride.startedAt,
      points: parsed.ride.samples.map((s) => [s.ts, s.lat, s.lng]),
    });
  });
  it("2198-S1 a held Ride with no positions says Already imported", async () => {
    const { store, calls, result } = await run(false, "held");
    expect(calls.map((c) => c[1])).toEqual([null]);
    expect(result).toEqual([
      { name: "again.fit", status: "duplicate", message: "Already imported" },
    ]);
    expect(await store.ids()).toEqual([]);
  });
  it("2198-S1 an absent Ride is imported", async () => {
    const { store, result } = await run(false, "absent");
    expect(result).toEqual([{ name: "again.fit", status: "imported" }]);
    expect(await store.ids()).toHaveLength(1);
  });
});
