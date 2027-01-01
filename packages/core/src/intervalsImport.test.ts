// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  type ActivitySource,
  analyseRide as analyseRideFile,
  type CancelToken,
  importFitFiles,
  isLargeSyncRange,
  listRides,
  memoryRideFileStore,
  type RemoteActivity,
  Ride,
  readOutdoorRide,
  type SourceResult,
  simulatedTurbo,
  syncIntervalsIcu,
  syncRangeFor,
} from "./index.js";

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const T0 = Date.UTC(2026, 10, 1, 8);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };
const CREDS = { athleteId: "i1", apiKey: "k" };
const RANGE = { from: "2026-11-01", to: "2026-11-07" };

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

function fit(serial: number, startMs: number, seconds = 300): Uint8Array {
  const START = Math.round((startMs - FIT_EPOCH_MS) / 1000);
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
    body.push(1, ...le(START + t, 4), 130, ...le(t * 500, 4), ...le(200, 2));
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

const day = (n: number): RemoteActivity => ({
  id: `a${n}`,
  name: `Ride ${n}`,
  startedAt: T0 + n * 86_400_000,
});

type Download = (
  a: RemoteActivity,
) => Promise<SourceResult<Uint8Array>> | SourceResult<Uint8Array>;
function fake(activities: RemoteActivity[], download?: Download) {
  const downloads: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const source: ActivitySource = {
    list: async () => ({ ok: true, value: activities }),
    download: async (a) => {
      downloads.push(a.id);
      inFlight++;
      peak = Math.max(peak, inFlight);
      try {
        await Promise.resolve();
        return await (
          download ??
          ((x) => ({
            ok: true as const,
            value: fit(Number(x.id.slice(1)), x.startedAt),
          }))
        )(a);
      } finally {
        inFlight--;
      }
    },
  };
  return { source, downloads, peak: () => peak };
}
const fail = (
  reason: "no-file" | "rate-limit" | "authentication" | "network",
  message: string = reason,
): SourceResult<Uint8Array> => ({ ok: false, reason, message });

describe("syncIntervalsIcu", () => {
  it("lists, downloads and imports each activity as an Outdoor Ride", async () => {
    const store = memoryRideFileStore();
    const { source } = fake([day(1), day(2)]);
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    expect(r).toMatchObject({ ok: true, end: "complete" });
    if (r.ok)
      expect(r.activities.map((a) => [a.id, a.status])).toEqual([
        ["a1", "imported"],
        ["a2", "imported"],
      ]);
    expect(await listRides(store)).toHaveLength(2);
  });

  it("requires credentials", async () => {
    const r = await syncIntervalsIcu(
      RANGE,
      null,
      fake([day(1)]).source,
      THRESHOLDS,
      memoryRideFileStore(),
    );
    expect(r).toMatchObject({ ok: false, reason: "no-credentials" });
  });

  it("reports a missing file and carries on", async () => {
    const store = memoryRideFileStore();
    const { source } = fake([day(1), day(2)], (a) =>
      a.id === "a1"
        ? fail("no-file")
        : { ok: true, value: fit(2, a.startedAt) },
    );
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    if (!r.ok) throw new Error("expected ok");
    expect(r.end).toBe("complete");
    expect(r.activities.map((a) => [a.id, a.status])).toEqual([
      ["a1", "no-file"],
      ["a2", "imported"],
    ]);
  });

  it("reports a network failure for that activity and carries on", async () => {
    const { source } = fake([day(1), day(2)], (a) =>
      a.id === "a1"
        ? fail("network", "offline")
        : { ok: true, value: fit(2, a.startedAt) },
    );
    const r = await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      THRESHOLDS,
      memoryRideFileStore(),
    );
    if (!r.ok) throw new Error("expected ok");
    expect(r.activities.map((a) => [a.id, a.status])).toEqual([
      ["a1", "failed"],
      ["a2", "imported"],
    ]);
  });

  it("treats a download that throws as a network failure", async () => {
    const { source } = fake([day(1)], () => {
      throw new Error("boom");
    });
    const r = await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      THRESHOLDS,
      memoryRideFileStore(),
    );
    if (!r.ok) throw new Error("expected ok");
    expect(r.activities[0]).toMatchObject({
      status: "failed",
      message: "boom",
    });
  });

  it("stops the sync on a rate limit with a clear reason", async () => {
    const store = memoryRideFileStore();
    const { source, downloads } = fake(
      [day(1), day(2), day(3), day(4), day(5)],
      (a) =>
        a.id === "a2"
          ? fail("rate-limit")
          : { ok: true, value: fit(Number(a.id.slice(1)), a.startedAt) },
    );
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store, {
      concurrency: 1,
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.end).toBe("stopped");
    expect(r.stopped?.reason).toBe("rate-limit");
    expect(r.stopped?.message).toMatch(/limiting/);
    expect(downloads).toEqual(["a1", "a2"]);
    expect(await listRides(store)).toHaveLength(1);
  });

  it("stops the sync on an authentication error", async () => {
    const { source } = fake([day(1), day(2)], () => fail("authentication"));
    const r = await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      THRESHOLDS,
      memoryRideFileStore(),
      { concurrency: 1 },
    );
    if (!r.ok) throw new Error("expected ok");
    expect(r.end).toBe("stopped");
    expect(r.stopped?.reason).toBe("authentication");
  });

  it("gives distinct results when listing fails", async () => {
    for (const reason of ["rate-limit", "authentication", "network"] as const) {
      const source: ActivitySource = {
        list: async () =>
          fail(reason) as SourceResult<readonly RemoteActivity[]>,
        download: async () => fail("no-file"),
      };
      expect(
        await syncIntervalsIcu(
          RANGE,
          CREDS,
          source,
          THRESHOLDS,
          memoryRideFileStore(),
        ),
      ).toMatchObject({ ok: false, reason });
    }
    const throwing: ActivitySource = {
      list: async () => {
        throw new Error("x");
      },
      download: async () => fail("no-file"),
    };
    expect(
      await syncIntervalsIcu(
        RANGE,
        CREDS,
        throwing,
        THRESHOLDS,
        memoryRideFileStore(),
      ),
    ).toMatchObject({ ok: false, reason: "network" });
  });

  it("downloads a few at a time", async () => {
    const f = fake([day(1), day(2), day(3), day(4), day(5), day(6)]);
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      f.source,
      THRESHOLDS,
      memoryRideFileStore(),
    );
    expect(f.peak()).toBe(3);
  });

  it("cancelling starts no further downloads and saves nothing half-way", async () => {
    const store = memoryRideFileStore();
    const token = { cancelled: false } as { cancelled: boolean };
    const { source, downloads } = fake(
      [day(1), day(2), day(3), day(4)],
      (a) => {
        if (a.id === "a2") token.cancelled = true;
        return { ok: true, value: fit(Number(a.id.slice(1)), a.startedAt) };
      },
    );
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store, {
      cancel: token as CancelToken,
      concurrency: 1,
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.end).toBe("cancelled");
    expect(downloads).toEqual(["a1", "a2"]);
    expect(r.activities.map((a) => a.id)).toEqual(["a1"]);
    const rides = await listRides(store);
    expect(rides).toHaveLength(1);
    for (const id of await store.ids())
      expect((await store.read(id)).length).toBe(1);
  });

  it("skips activities matching a Ride in the app without downloading them", async () => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "mine.fit", bytes: fit(99, day(1).startedAt + 60_000) }],
      THRESHOLDS,
      store,
    );
    const { source, downloads } = fake([day(1), day(2)]);
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    if (!r.ok) throw new Error("expected ok");
    expect(r.activities.map((a) => [a.id, a.status])).toEqual([
      ["a1", "recorded"],
      ["a2", "imported"],
    ]);
    expect(downloads).toEqual(["a2"]);
  });

  it("skips a file already imported when the activity time differs", async () => {
    const store = memoryRideFileStore();
    await importFitFiles(
      [{ name: "x.fit", bytes: fit(1, day(1).startedAt) }],
      THRESHOLDS,
      store,
    );
    const shifted = { ...day(1), startedAt: day(1).startedAt + 3 * 3600_000 };
    const r = await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([shifted], () => ({ ok: true, value: fit(1, day(1).startedAt) }))
        .source,
      THRESHOLDS,
      store,
    );
    if (!r.ok) throw new Error("expected ok");
    expect(r.activities[0]).toMatchObject({
      status: "duplicate",
      message: "Already imported",
    });
    expect(await store.ids()).toHaveLength(1);
  });

  it("never changes or deletes an existing Ride when re-run", async () => {
    const store = memoryRideFileStore();
    const source = fake([day(1), day(2), day(3)], (a) =>
      a.id === "a3"
        ? fail("no-file")
        : { ok: true, value: fit(Number(a.id.slice(1)), a.startedAt) },
    ).source;
    await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    const snapshot = async () =>
      Object.fromEntries(
        await Promise.all(
          (await store.ids()).map(
            async (id) => [id, await store.read(id)] as const,
          ),
        ),
      );
    const before = await snapshot();
    const again = await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      THRESHOLDS,
      store,
    );
    expect(await snapshot()).toEqual(before);
    if (!again.ok) throw new Error("expected ok");
    expect(
      again.activities.filter((a) => a.status === "imported"),
    ).toHaveLength(0);
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([day(1), day(2)], () => fail("rate-limit")).source,
      THRESHOLDS,
      store,
    );
    expect(await snapshot()).toEqual(before);
  });
});

describe("syncRangeFor", () => {
  const at = (y: number, m: number, d: number) =>
    new Date(y, m - 1, d, 12).getTime();
  it("6 weeks covers the last 6 weeks up to today", () => {
    expect(syncRangeFor("6-weeks", at(2026, 11, 7))).toEqual({
      from: "2026-09-26",
      to: "2026-11-07",
    });
  });
  it("6 weeks crosses a year boundary and a leap day", () => {
    expect(syncRangeFor("6-weeks", at(2027, 1, 10)).from).toBe("2026-11-29");
    expect(syncRangeFor("6-weeks", at(2024, 3, 10))).toEqual({
      from: "2024-01-28",
      to: "2024-03-10",
    });
  });
  it("This season runs from 1 January of the current year to today", () => {
    expect(syncRangeFor("this-season", at(2026, 11, 7))).toEqual({
      from: "2026-01-01",
      to: "2026-11-07",
    });
  });
  it("This season on 1 January itself is a single day", () => {
    expect(syncRangeFor("this-season", at(2027, 1, 1))).toEqual({
      from: "2027-01-01",
      to: "2027-01-01",
    });
  });
  it("This season on 31 December still starts in that year", () => {
    expect(syncRangeFor("this-season", at(2024, 12, 31))).toEqual({
      from: "2024-01-01",
      to: "2024-12-31",
    });
  });
  it("Since start runs from 1 January 2000 to today", () => {
    expect(syncRangeFor("since-start", at(2026, 11, 7))).toEqual({
      from: "2000-01-01",
      to: "2026-11-07",
    });
  });
});

describe("isLargeSyncRange", () => {
  it("is false up to a year and true beyond, counting leap years", () => {
    expect(isLargeSyncRange({ from: "2026-01-01", to: "2026-12-31" })).toBe(
      false,
    );
    expect(isLargeSyncRange({ from: "2023-03-01", to: "2024-03-01" })).toBe(
      true,
    );
    expect(isLargeSyncRange({ from: "2024-01-01", to: "2024-12-31" })).toBe(
      false,
    );
    expect(isLargeSyncRange({ from: "2024-01-01", to: "2025-01-02" })).toBe(
      true,
    );
    expect(isLargeSyncRange({ from: "2000-01-01", to: "2026-11-07" })).toBe(
      true,
    );
  });
});

describe("syncIntervalsIcu progress", () => {
  it("reports the total and each activity as it is dealt with", async () => {
    const seen: string[] = [];
    const { source } = fake([day(1), day(2)]);
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      THRESHOLDS,
      memoryRideFileStore(),
      { concurrency: 1, onProgress: (p) => seen.push(`${p.done}/${p.total}`) },
    );
    expect(seen).toEqual(["0/2", "1/2", "2/2"]);
  });
});

describe("synced indoor rides", () => {
  const indoorDay = (n: number, indoor?: boolean): RemoteActivity => ({
    ...day(n),
    name: "Threshold 3x14",
    ...(indoor === undefined ? {} : { indoor }),
  });

  it("keeps an indoor activity's name, indoor classification, chart and power Load", async () => {
    const store = memoryRideFileStore();
    const { source } = fake([indoorDay(1, true)]);
    await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    const [ride] = await listRides(store);
    expect(ride).toMatchObject({
      name: "Threshold 3x14",
      outdoor: false,
      loadSource: "power",
    });
    expect(ride!.powerGraph.length).toBeGreaterThan(0);
    const a = analyseRideFile(await store.read(ride!.id));
    expect(a.name).toBe("Threshold 3x14");
    expect(a.chart.power.length).toBeGreaterThan(0);
  });

  it("shows an outdoor activity as Outdoor, and an unclassified one too", async () => {
    const store = memoryRideFileStore();
    const { source } = fake([indoorDay(1, false), indoorDay(2)]);
    await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    const rides = await listRides(store);
    expect(rides.map((r) => r.outdoor)).toEqual([true, true]);
  });

  it("uses heart rate for Load only when power or FTP is missing", async () => {
    const store = memoryRideFileStore();
    const { source } = fake([indoorDay(1, true)]);
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      source,
      { thresholdHeartRate: 170 },
      store,
    );
    expect((await listRides(store))[0]).toMatchObject({
      loadSource: "heart rate",
    });
  });

  it("corrects a ride synced wrongly on the next sync, without duplicating", async () => {
    const store = memoryRideFileStore();
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([indoorDay(1)]).source,
      THRESHOLDS,
      store,
    );
    expect((await listRides(store))[0]).toMatchObject({ outdoor: true });
    const r = await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([indoorDay(1, true)]).source,
      THRESHOLDS,
      store,
    );
    expect(r.ok && r.activities[0]?.status).toBe("recorded");
    const rides = await listRides(store);
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({ name: "Threshold 3x14", outdoor: false });
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([indoorDay(1, true)]).source,
      THRESHOLDS,
      store,
    );
    expect(await listRides(store)).toHaveLength(1);
  });

  it("never replaces or duplicates a ride the app recorded", async () => {
    const store = memoryRideFileStore();
    const startedAt = day(1).startedAt;
    let now = startedAt;
    const turbo = simulatedTurbo();
    const s = Ride.start({
      name: "My workout",
      text: "-1m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: store.file("app"),
    });
    if (!s.ok) throw new Error(s.message);
    turbo.setPedalling(true);
    turbo.setPower(100);
    s.ride.tick();
    now += 1000;
    s.ride.tick();
    s.ride.finish();
    await importFitFiles(
      [
        {
          name: "x",
          bytes: fit(5, startedAt + 30_000),
          rideName: "Threshold 3x14",
          indoor: true,
        },
      ],
      THRESHOLDS,
      store,
    );
    await syncIntervalsIcu(
      RANGE,
      CREDS,
      fake([indoorDay(1, true)]).source,
      THRESHOLDS,
      store,
    );
    const rides = await listRides(store);
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({
      id: "app",
      name: "My workout",
      outdoor: false,
    });
  });
});

describe("a ride's FTP and Load are fixed when it is saved", () => {
  const storedOf = async (store: ReturnType<typeof memoryRideFileStore>) => {
    const id = (await store.ids())[0]!;
    const ride = readOutdoorRide(await store.read(id))!;
    return {
      ftp: ride.load.ftp,
      load: ride.load.load,
      method: ride.load.method,
    };
  };
  const once = (thresholds: { ftp?: number; thresholdHeartRate?: number }) => {
    const store = memoryRideFileStore();
    return importFitFiles(
      [{ name: "a.fit", bytes: fit(1, T0) }],
      thresholds,
      store,
    ).then(() => store);
  };

  it("a synced ride stores the app's FTP and the Load calculated with it", async () => {
    const store = await once(THRESHOLDS);
    expect(await storedOf(store)).toMatchObject({ ftp: 200, method: "power" });
  });

  it("changing the FTP and syncing again leaves the stored FTP and Load as they were", async () => {
    const store = await once(THRESHOLDS);
    const before = await storedOf(store);
    await importFitFiles(
      [{ name: "a.fit", bytes: fit(1, T0) }],
      { ftp: 300, thresholdHeartRate: 170 },
      store,
    );
    expect(await storedOf(store)).toEqual(before);
    expect((await listRides(store))[0]?.load).toBe(before.load);
  });

  it("with no FTP, a synced ride stores no FTP and takes its Load from heart rate or none", async () => {
    const store = await once({ thresholdHeartRate: 170 });
    const stored = await storedOf(store);
    expect(stored.ftp).toBeNull();
    expect(stored.method).not.toBe("power");
    expect((await listRides(store))[0]?.powerGraph).toEqual([]);
  });

  it("a ride recorded in the app keeps the FTP it started with", async () => {
    const store = memoryRideFileStore();
    let now = T0;
    const turbo = simulatedTurbo();
    const s = Ride.start({
      name: "Mine",
      text: "-1m 50%",
      ftp: 250,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: store.file("app"),
    });
    if (!s.ok) throw new Error(s.message);
    turbo.setPedalling(true);
    turbo.setPower(100);
    s.ride.tick();
    now += 1000;
    s.ride.tick();
    s.ride.finish();
    const first = analyseRideFile(await store.read("app"));
    const load = (await listRides(store))[0]?.load;
    expect(first.ftp).toBe(250);
    expect(analyseRideFile(await store.read("app")).ftp).toBe(250);
    expect((await listRides(store))[0]?.load).toBe(load);
  });
});

describe("a deleted Ride stays deleted from outside", () => {
  it("an intervals.icu sync and an outdoor import do not bring a deleted Ride back", async () => {
    const store = memoryRideFileStore();
    const gone = new Set<string>();
    const isDeleted = (id: string) => gone.has(id);
    const { source } = fake([day(1)]);
    await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store);
    const id = (await store.ids())[0] ?? "";
    expect(id).not.toBe("");
    gone.add(id);
    store.file(id).clear();
    await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store, {
      isDeleted,
    });
    expect(await store.ids()).toEqual([]);
    const files = [{ name: "a.fit", bytes: fit(1, day(1).startedAt) }];
    const [again] = await importFitFiles(files, THRESHOLDS, store, isDeleted);
    expect(again?.status).toBe("recorded");
    expect(await store.ids()).toEqual([]);
  });
});

describe("1935-S2 unreadable activities", () => {
  it("1935-S2 sync passes the unreadable count on", async () => {
    const source: ActivitySource = {
      list: async () => ({ ok: true, value: [], unreadable: 1 }),
      download: async () => ({ ok: false, reason: "no-file", message: "x" }),
    };
    const r = await syncIntervalsIcu(
      RANGE,
      { athleteId: "i1", apiKey: "k" },
      source,
      THRESHOLDS,
      memoryRideFileStore(),
    );
    expect(r).toEqual({
      ok: true,
      end: "complete",
      activities: [],
      unreadable: 1,
    });
  });
});

describe("2388 account Rides", () => {
  it("2388-S1 an activity whose start matches a Ride on the account is recorded, not downloaded", async () => {
    const store = memoryRideFileStore();
    const { source, downloads } = fake([day(1), day(2)]);
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store, {
      accountRides: async () => [{ startedAt: day(1).startedAt + 60_000 }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(
      r.activities.map((a) => [
        a.id,
        a.status,
        "message" in a ? a.message : undefined,
      ]),
    ).toEqual([
      ["a1", "recorded", "Already in the app"],
      ["a2", "imported", undefined],
    ]);
    expect(downloads).toEqual(["a2"]);
    expect(await listRides(store)).toHaveLength(1);
  });

  it("2388-S2 an account that cannot be read brings in nothing", async () => {
    const store = memoryRideFileStore();
    const { source, downloads } = fake([day(1), day(2)]);
    const r = await syncIntervalsIcu(RANGE, CREDS, source, THRESHOLDS, store, {
      accountRides: async () => {
        throw new Error("503");
      },
    });
    expect(r).toEqual({
      ok: false,
      reason: "network",
      message:
        "Could not read the Rides on your account, so nothing was brought in. Check your connection and try again.",
    });
    expect(downloads).toEqual([]);
    expect(await listRides(store)).toHaveLength(0);
  });
});
