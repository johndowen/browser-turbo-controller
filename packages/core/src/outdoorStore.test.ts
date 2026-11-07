// Behaviour tests for importing several FIT files into the Ride File store.
import { describe, expect, it } from "vitest";
import { analyseRide, buildCalendar, fitnessSeries, dailyLoads, findInterruptedRide, importFitFiles, listRides, memoryRideFileStore, serialiseBackup, parseBackup } from "./index.js";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const START = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };

function crc16(bytes: number[]): number {
  const table = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[byte & 0xf]!;
    tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[(byte >> 4) & 0xf]!;
  }
  return crc;
}
const le = (v: number, n: number) => Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

/** A FIT file of `seconds` records at constant power and heart rate. */
function fit(serial: number, seconds: number, power = 200): Uint8Array {
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(0x41, 0, 0, 20, 0, 4, 253, 4, 0x86, 3, 1, 2, 5, 4, 0x86, 7, 2, 0x84);
  for (let t = 0; t < seconds; t++) body.push(1, ...le(START + t, 4), 130, ...le(t * 5 * 100, 4), ...le(power, 2));
  const header = [14, 0x20, ...le(2132, 2), ...le(body.length, 4), 0x2e, 0x46, 0x49, 0x54];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

describe("importFitFiles", () => {
  it("imports each file and reports a result per file", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles([{ name: "a.fit", bytes: fit(1, 600) }, { name: "b.fit", bytes: fit(2, 300) }], THRESHOLDS, store);
    expect(results.map((r) => [r.name, r.status])).toEqual([["a.fit", "imported"], ["b.fit", "imported"]]);
    expect(await store.ids()).toHaveLength(2);
  });

  it("skips the same file imported twice as already imported", async () => {
    const store = memoryRideFileStore();
    await importFitFiles([{ name: "a.fit", bytes: fit(1, 600) }], THRESHOLDS, store);
    const again = await importFitFiles([{ name: "copy.fit", bytes: fit(1, 600) }, { name: "same.fit", bytes: fit(1, 600) }], THRESHOLDS, store);
    expect(again).toEqual([
      { name: "copy.fit", status: "duplicate", message: "Already imported" },
      { name: "same.fit", status: "duplicate", message: "Already imported" },
    ]);
    expect(await store.ids()).toHaveLength(1);
  });

  it("fails a bad file with a reason and still imports the rest", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles([{ name: "bad.fit", bytes: new Uint8Array([1, 2, 3]) }, { name: "ok.fit", bytes: fit(1, 600) }], THRESHOLDS, store);
    expect(results[0]).toMatchObject({ name: "bad.fit", status: "failed" });
    expect((results[0] as { message: string }).message).not.toBe("");
    expect(results[1]).toMatchObject({ name: "ok.fit", status: "imported" });
    expect(await store.ids()).toHaveLength(1);
  });

  it("stores each Ride whole: one line, nothing partial when a write fails", async () => {
    const store = memoryRideFileStore();
    await importFitFiles([{ name: "a.fit", bytes: fit(1, 600) }], THRESHOLDS, store);
    expect(await store.read((await store.ids())[0]!)).toHaveLength(1);
    const failing = { ...store, file: () => { throw new Error("disk full"); } };
    const results = await importFitFiles([{ name: "b.fit", bytes: fit(2, 600) }, { name: "c.fit", bytes: fit(3, 600) }], THRESHOLDS, failing);
    expect(results.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(await store.ids()).toHaveLength(1);
  });
});

describe("imported Outdoor Rides in the app", () => {
  const setup = async () => {
    const store = memoryRideFileStore();
    await importFitFiles([{ name: "a.fit", bytes: fit(1, 3600) }], THRESHOLDS, store);
    return store;
  };

  it("appear on the Calendar with their stored Load and count in the week summary and Fitness", async () => {
    const store = await setup();
    const rides = await listRides(store);
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({ durationSeconds: 3600, averagePower: 200, averageHeartRate: 130 });
    expect(rides[0]!.load).toBeCloseTo(100, 6);
    const weeks = buildCalendar(rides, "2026-11-08");
    expect(weeks[0]).toMatchObject({ rideCount: 1, durationSeconds: 3600 });
    expect(weeks[0]!.load).toBeCloseTo(100, 6);
    const series = fitnessSeries({ loads: dailyLoads(rides), finalDay: "2026-11-08" });
    expect(series.find((d) => d.date === localDate(rides[0]!.startedAt))!.fitness).toBeGreaterThan(0);
  });

  it("open in Analysis", async () => {
    const store = await setup();
    const [id] = await store.ids();
    const analysis = analyseRide(await store.read(id!));
    expect(analysis.ridden).toMatchObject({ averagePower: 200, durationSeconds: 3600 });
    expect(analysis.chart.power).toHaveLength(3600);
  });

  it("are not offered for Resume and survive backup and restore", async () => {
    const store = await setup();
    expect(await findInterruptedRide(store)).toBeNull();
    const [id] = await store.ids();
    const text = await serialiseBackup({ profile: { ftp: 200 }, workouts: [], rideIds: [id!], readRide: (i) => store.read(i) });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.backup.rides[0]!.lines).toEqual(await store.read(id!));
  });
});

const localDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
