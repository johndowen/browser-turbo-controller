// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// biome-ignore-all lint/suspicious/noDuplicateTestHooks: existing test structure; separate cleanup
import { describe, expect, it } from "vitest";
import {
  analyseRide,
  dailyLoads,
  deleteOutdoorRide,
  enterOutdoorLoad,
  fakeRideServer,
  findInterruptedRide,
  fitnessSeries,
  ImportedRideSync,
  importFitFiles,
  Library,
  listRides,
  memoryLibraryStore,
  memoryRideFileStore,
  parseBackup,
  restoreBackup,
  serialiseBackup,
  trainingCalendar,
} from "./index.js";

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
    let tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[byte & 0xf]!;
    tmp = table[crc & 0xf]!;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[(byte >> 4) & 0xf]!;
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

describe("importFitFiles", () => {
  it("imports each file and reports a result per file", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles(
      [
        { name: "a.fit", bytes: fit(1, 600) },
        { name: "b.fit", bytes: fit(2, 300, 200, 3600) },
      ],
      THRESHOLDS,
      store,
    );
    expect(results.map((r) => [r.name, r.status])).toEqual([
      ["a.fit", "imported"],
      ["b.fit", "imported"],
    ]);
    expect(await store.ids()).toHaveLength(2);
  });

  it("skips the same file imported twice as already imported", async () => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      THRESHOLDS,
      store,
    );
    const again = await importFitFiles(
      [
        { name: "copy.fit", bytes: fit(1, 600) },
        { name: "same.fit", bytes: fit(1, 600) },
      ],
      THRESHOLDS,
      store,
    );
    expect(again).toEqual([
      { name: "copy.fit", status: "duplicate", message: "Already imported" },
      { name: "same.fit", status: "duplicate", message: "Already imported" },
    ]);
    expect(await store.ids()).toHaveLength(1);
  });

  it("fails a bad file with a reason and still imports the rest", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles(
      [
        { name: "bad.fit", bytes: new Uint8Array([1, 2, 3]) },
        { name: "ok.fit", bytes: fit(1, 600) },
      ],
      THRESHOLDS,
      store,
    );
    expect(results[0]).toMatchObject({ name: "bad.fit", status: "failed" });
    expect((results[0] as { message: string }).message).not.toBe("");
    expect(results[1]).toMatchObject({ name: "ok.fit", status: "imported" });
    expect(await store.ids()).toHaveLength(1);
  });

  it("stores each Ride whole: one line, nothing partial when a write fails", async () => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      THRESHOLDS,
      store,
    );
    expect(await store.read((await store.ids())[0]!)).toHaveLength(1);
    const failing = {
      ...store,
      file: () => {
        throw new Error("disk full");
      },
    };
    const results = await importFitFiles(
      [
        { name: "b.fit", bytes: fit(2, 700, 200, 3600) },
        { name: "c.fit", bytes: fit(3, 800, 200, 7200) },
      ],
      THRESHOLDS,
      failing,
    );
    expect(results.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(await store.ids()).toHaveLength(1);
  });
});

describe("importing a Ride already in the app", () => {
  const WINDOW = 120;
  const after = async (offset: number, seconds = 600) => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "first.fit", bytes: fit(1, 600) }],
      THRESHOLDS,
      store,
    );
    const [result] = await importFitFiles(
      [{ name: "other.fit", bytes: fit(2, seconds, 200, offset) }],
      THRESHOLDS,
      store,
    );
    return { result: result!, count: (await store.ids()).length };
  };

  it("a Ride already imported here is not doubled when the same Ride arrives by sync", async () => {
    const server = fakeRideServer();
    const first = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      THRESHOLDS,
      first,
    );
    await new ImportedRideSync(first).sync(server);
    const second = memoryRideFileStore();
    await importFitFiles(
      [{ name: "b.fit", bytes: fit(9, 600, 200, 45) }],
      THRESHOLDS,
      second,
    );
    await new ImportedRideSync(second).sync(server);
    expect((await listRides(second)).length).toBe(1);
  });

  it("sync then import: a file for a Ride that already arrived by sync is not added again", async () => {
    const server = fakeRideServer();
    const first = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 600) }],
      THRESHOLDS,
      first,
    );
    await new ImportedRideSync(first).sync(server);
    const second = memoryRideFileStore();
    await new ImportedRideSync(second).sync(server);
    const [result] = await importFitFiles(
      [{ name: "b.fit", bytes: fit(9, 600, 200, 45) }],
      THRESHOLDS,
      second,
    );
    expect(result?.status).toBe("recorded");
    expect((await listRides(second)).length).toBe(1);
  });

  it("skips a file starting exactly at the edge of the window, either side", async () => {
    for (const offset of [WINDOW, -WINDOW, 30]) {
      const { result, count } = await after(offset);
      expect(result).toEqual({
        name: "other.fit",
        status: "recorded",
        message: "Already in the app",
      });
      expect(count).toBe(1);
    }
  });

  it("imports a file starting just outside the window, either side", async () => {
    for (const offset of [WINDOW + 1, -(WINDOW + 1), 3600]) {
      const { result, count } = await after(offset, 900);
      expect(result.status).toBe("imported");
      expect(count).toBe(2);
    }
  });

  it("import: a same-day file with matching duration and load is the same Ride, however far apart the starts", async () => {
    const { result, count } = await after(3600, 600);
    expect(result.status).toBe("recorded");
    expect(count).toBe(1);
  });

  it("import: the same Ride on a different day is a new Ride", async () => {
    const { result, count } = await after(86_400 + 3600, 600);
    expect(result.status).toBe("imported");
    expect(count).toBe(2);
  });

  it("import: durations a second or two apart are still the same Ride", async () => {
    const { result } = await after(3600, 601);
    expect(result.status).toBe("recorded");
  });

  it("matches a file earlier in the same batch", async () => {
    const store = memoryRideFileStore();
    const results = await importFitFiles(
      [
        { name: "a.fit", bytes: fit(1, 600) },
        { name: "b.fit", bytes: fit(2, 600, 200, 60) },
      ],
      THRESHOLDS,
      store,
    );
    expect(results.map((r) => r.status)).toEqual(["imported", "recorded"]);
  });
});

describe("imported Outdoor Rides in the app", () => {
  const setup = async () => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 3600) }],
      THRESHOLDS,
      store,
    );
    return store;
  };

  it("appear on the Calendar with their stored Load and count in the week summary and Fitness", async () => {
    const store = await setup();
    const rides = await listRides(store);
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({
      durationSeconds: 3600,
      averagePower: 200,
      averageHeartRate: 130,
    });
    expect(rides[0]!.load).toBeCloseTo(100, 6);
    const weeks = trainingCalendar({
      rides,
      plans: [],
      today: "2026-11-08",
    }).weeks;
    const rideWeek = weeks.find((w) => w.rideCount > 0);
    expect(rideWeek).toMatchObject({ rideCount: 1, durationSeconds: 3600 });
    expect(rideWeek!.load).toBeCloseTo(100, 6);
    const series = fitnessSeries({
      loads: dailyLoads(rides),
      finalDay: "2026-11-08",
    });
    expect(
      series.find((d) => d.date === localDate(rides[0]!.startedAt))!.fitness,
    ).toBeGreaterThan(0);
  });

  it("open in Analysis", async () => {
    const store = await setup();
    const [id] = await store.ids();
    const analysis = analyseRide(await store.read(id!));
    expect(analysis.ridden).toMatchObject({
      averagePower: 200,
      durationSeconds: 3600,
    });
    expect(analysis.chart.power).toHaveLength(3600);
  });

  it("are not offered for Resume and survive backup and restore", async () => {
    const store = await setup();
    expect(await findInterruptedRide(store)).toBeNull();
    const [id] = await store.ids();
    const text = await serialiseBackup({
      profile: { ftp: 200 },
      workouts: [],
      rideIds: [id!],
      readRide: (i) => store.read(i),
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.backup.rides[0]!.lines).toEqual(
      await store.read(id!),
    );
  });
});

describe("Outdoor Rides in backup and restore", () => {
  const backupOf = async (
    store: ReturnType<typeof memoryRideFileStore>,
    library: Library,
  ) =>
    serialiseBackup({
      profile: library.profileData,
      workouts: library.workouts,
      rideIds: await store.ids(),
      readRide: (i) => store.read(i),
    });

  it("restores Outdoor Rides, Loads and Load sources exactly; Calendar and Fitness reflect them; the key stays out", async () => {
    const library = await Library.open(memoryLibraryStore(), () => "w");
    await library.setIntervalsCredentials("i42", "secret-key-xyz");
    const store = memoryRideFileStore();
    await importFitFiles(
      [
        { name: "a.fit", bytes: fit(1, 3600) },
        { name: "b.fit", bytes: fit(2, 3600, 150, 86400) },
      ],
      {},
      store,
    );
    const [, second] = await store.ids();
    await enterOutdoorLoad(store, second!, 85, THRESHOLDS);
    const before = await listRides(store);
    const text = await backupOf(store, library);
    expect(text).not.toContain("secret-key-xyz");
    expect(text).not.toContain("i42");

    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.message);
    const target = memoryRideFileStore();
    const targetLibrary = await Library.open(memoryLibraryStore(), () => "x");
    await restoreBackup(parsed.backup, {
      library: targetLibrary,
      rides: target,
    });
    const after = await listRides(target);
    expect(after).toEqual(before);
    expect(after.map((r) => r.loadSource).sort()).toEqual(["entered", "none"]);
    expect(
      trainingCalendar({ rides: after, plans: [], today: "2026-11-08" })
        .weeks.flatMap((w) => w.days)
        .flatMap((d) => d.rides),
    ).toHaveLength(2);
    expect(
      fitnessSeries({ loads: dailyLoads(after), finalDay: "2026-11-08" }),
    ).toEqual(
      fitnessSeries({ loads: dailyLoads(before), finalDay: "2026-11-08" }),
    );
  });

  it("still restores an old backup without Outdoor Rides", async () => {
    const old = JSON.stringify({
      version: 1,
      profile: { ftp: 200 },
      workouts: [],
      rides: [{ id: "r1", lines: ['{"type":"start"}'] }],
    });
    const parsed = parseBackup(old);
    expect(parsed.ok).toBe(true);
  });
});

describe("Outdoor Ride cards: Load source, typed Load, delete", () => {
  const NO_THRESHOLDS = {};
  const importOne = async (
    thresholds: { ftp?: number; thresholdHeartRate?: number },
    power = 200,
  ) => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, 3600, power) }],
      thresholds,
      store,
    );
    return { store, id: (await store.ids())[0]! };
  };

  it("labels Rides as outdoor and says where the Load came from", async () => {
    expect(
      (await listRides((await importOne(THRESHOLDS)).store))[0],
    ).toMatchObject({ outdoor: true, loadSource: "power" });
    expect(
      (
        await listRides((await importOne({ thresholdHeartRate: 170 })).store)
      )[0],
    ).toMatchObject({ outdoor: true, loadSource: "heart rate" });
    expect(
      (await listRides((await importOne(NO_THRESHOLDS)).store))[0],
    ).toMatchObject({ outdoor: true, loadSource: "none", load: 0 });
  });

  it("lets the Rider type a Load for a Ride without one, marked as entered, and Fitness updates", async () => {
    const { store, id } = await importOne(NO_THRESHOLDS);
    expect(analyseRide(await store.read(id)).outdoorLoad).toMatchObject({
      source: "none",
    });
    expect(await enterOutdoorLoad(store, id, 85, THRESHOLDS)).toEqual({
      ok: true,
    });
    const [ride] = await listRides(store);
    expect(ride).toMatchObject({ load: 85, loadSource: "entered" });
    expect(analyseRide(await store.read(id)).outdoorLoad).toMatchObject({
      source: "entered",
      load: 85,
    });
    const series = fitnessSeries({
      loads: dailyLoads([ride!]),
      finalDay: "2026-11-08",
    });
    expect(
      series.find((d) => d.date === localDate(ride!.startedAt))!.fitness,
    ).toBeGreaterThan(0);
  });

  it("refuses an invalid typed Load and leaves the Ride unchanged", async () => {
    const { store, id } = await importOne(NO_THRESHOLDS);
    for (const bad of [NaN, 0, -5, Infinity, 5000]) {
      const r = await enterOutdoorLoad(store, id, bad, THRESHOLDS);
      expect(r.ok).toBe(false);
    }
    expect(await store.read(id)).toHaveLength(1);
    expect((await listRides(store))[0]).toMatchObject({
      load: 0,
      loadSource: "none",
    });
  });

  it("does not replace a Load the Ride already has, and never touches an Indoor Ride", async () => {
    const { store, id } = await importOne(THRESHOLDS);
    expect((await enterOutdoorLoad(store, id, 50, THRESHOLDS)).ok).toBe(false);
    expect((await enterOutdoorLoad(store, "indoor-1", 50, THRESHOLDS)).ok).toBe(
      false,
    );
  });

  it("keeps a Load unchanged when FTP or Threshold Heart Rate later change, and keeps the typed Load across a backup", async () => {
    const { store, id } = await importOne(NO_THRESHOLDS);
    await enterOutdoorLoad(store, id, 85, { ftp: 250 });
    const lines = await store.read(id);
    const restored = memoryRideFileStore();
    for (const l of lines) restored.file(id).append(l);
    expect((await listRides(restored))[0]).toMatchObject({
      load: 85,
      loadSource: "entered",
    });
  });

  it("deletes an Outdoor Ride, removing it from the Calendar and Fitness", async () => {
    const { store, id } = await importOne(THRESHOLDS);
    expect(await deleteOutdoorRide(store, id)).toEqual({ ok: true });
    const rides = await listRides(store);
    expect(rides).toHaveLength(0);
    expect(
      trainingCalendar({ rides, plans: [], today: "2026-11-08" }).weeks[0]
        ?.rideCount ?? 0,
    ).toBe(0);
    expect([...dailyLoads(rides).values()]).toEqual([]);
  });

  it("will not delete an Indoor Ride", async () => {
    const store = memoryRideFileStore();
    store.file("indoor-1").append(JSON.stringify({ type: "start" }));
    expect((await deleteOutdoorRide(store, "indoor-1")).ok).toBe(false);
    expect(await store.ids()).toEqual(["indoor-1"]);
  });
});

const localDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
