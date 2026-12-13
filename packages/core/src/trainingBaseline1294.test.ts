import { describe, expect, it } from "vitest";
import {
  importedServerId,
  listRides,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideSummary,
  simulatedHeartRateStrap,
  simulatedTurbo,
  trainingBaseline,
} from "./index.js";

const at = (day: string, time = "12:00") =>
  new Date(`${day}T${time}:00`).getTime();

function record(
  store: RideFileStore,
  id: string,
  startedAt: number,
  samples: readonly (readonly [number, number])[],
) {
  let now = startedAt;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: id,
    text: "Main\n-3000s 100%",
    ftp: 200,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!started.ok) throw new Error(started.message);
  const r = started.ride;
  turbo.setPedalling(true);
  r.tick();
  for (const [power, step] of samples) {
    turbo.setPower(power);
    now += step;
    r.tick();
  }
  r.finish();
}

const efforts = (
  list: readonly (readonly [number, number])[],
): (readonly [number, number])[] =>
  list.flatMap(([p, n]) => Array.from({ length: n }, () => [p, 1000] as const));

async function summaries(
  store: RideFileStore,
  loads: Record<string, number | null>,
): Promise<RideSummary[]> {
  return (await listRides(store)).map((s) => ({
    ...s,
    load: s.id in loads ? (loads[s.id] ?? null) : s.load,
  }));
}

const TODAY = "2026-12-16";
const noDownload = async () => null;

describe("1294 baseline", () => {
  it("1294-S1 weekly load and exact seconds per zone and band", async () => {
    const store = memoryRideFileStore();
    record(
      store,
      "r1",
      at("2026-12-15"),
      efforts([
        [260, 30],
        [100, 60],
        [0, 10],
        [160, 20],
      ]),
    );
    const rides = await summaries(store, { r1: 12 });
    const b = await trainingBaseline({ today: TODAY, ftp: 200, rides, store });
    const week = b.weeks[5];
    expect(week?.load).toBe(12);
    expect(week?.zones).toEqual([70, 0, 20, 0, 0, 30, 0]);
    expect(week?.bands).toEqual({ low: 70, tempo: 20, high: 30 });
  });

  it("1294-S2 a gap adds nothing, each sample counts 1 s", async () => {
    const store = memoryRideFileStore();
    record(store, "r1", at("2026-12-15"), efforts([[210, 15]]));
    let seen = 0;
    const shifted = (await store.read("r1")).map((line) => {
      const e = JSON.parse(line);
      if (e.type !== "sample" || ++seen <= 10) return line;
      return JSON.stringify({ ...e, ts: e.ts + 4000 });
    });
    const gapped = memoryRideFileStore();
    const f = gapped.file("r1");
    for (const l of shifted) f.append(l);
    const rides = await summaries(gapped, {});
    const store2 = gapped;
    const b = await trainingBaseline({
      today: TODAY,
      ftp: 200,
      rides,
      store: store2,
    });
    expect(b.weeks[5]?.zones?.[3]).toBe(15);
  });

  it("1294-S3 load sums every Ride, zones only the powered one, no power counted", async () => {
    const store = memoryRideFileStore();
    record(store, "p", at("2026-12-14"), efforts([[210, 5]]));
    record(store, "h", at("2026-12-15"), []);
    record(store, "n", at("2026-12-15", "13:00"), efforts([[210, 3]]));
    const rides = (await summaries(store, { p: 20, n: null })).filter(
      (r) => r.id === "p" || r.id === "n",
    );
    const p = rides.find((r) => r.id === "p");
    if (p) rides.push({ ...p, id: "h", load: 15, startedAt: at("2026-12-15") });
    const b = await trainingBaseline({ today: TODAY, ftp: 200, rides, store });
    const week = b.weeks[5];
    expect(week?.load).toBe(35);
    expect(week?.noPower).toBe(1);
    expect(week?.zones?.[3]).toBe(8);
  });

  it("1294-S4 no FTP gives load but no zone or band times", async () => {
    const store = memoryRideFileStore();
    record(store, "r1", at("2026-12-15"), efforts([[210, 5]]));
    const rides = await summaries(store, { r1: 30 });
    const b = await trainingBaseline({ today: TODAY, ftp: null, rides, store });
    expect(b.weeks).toHaveLength(6);
    expect(b.weeks[5]?.load).toBe(30);
    expect(b.weeks.every((w) => w.zones === null && w.bands === null)).toBe(
      true,
    );
    expect(b.totalZones).toBeNull();
  });

  it("1294-S5 six local Monday weeks, the day before the first is left out", async () => {
    const store = memoryRideFileStore();
    record(store, "first", at("2026-11-09", "00:30"), efforts([[100, 2]]));
    record(store, "before", at("2026-11-08", "23:30"), efforts([[100, 2]]));
    record(store, "now", at("2026-12-14", "00:30"), efforts([[100, 2]]));
    const rides = await summaries(store, { first: 1, before: 2, now: 4 });
    const b = await trainingBaseline({ today: TODAY, ftp: 200, rides, store });
    expect(b.weeks.map((w) => w.weekStart)).toEqual([
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
    expect(b.weeks[0]?.load).toBe(1);
    expect(b.weeks[5]?.load).toBe(4);
    expect(b.weeks.reduce((s, w) => s + w.load, 0)).toBe(5);
  });

  it("1294-S6 the FTP given decides the zone", async () => {
    const store = memoryRideFileStore();
    record(store, "r1", at("2026-12-15"), efforts([[240, 1]]));
    const rides = await summaries(store, {});
    const b = await trainingBaseline({ today: TODAY, ftp: 250, rides, store });
    expect(b.weeks[5]?.zones?.[3]).toBe(1);
    expect(b.weeks[5]?.zones?.[4]).toBe(0);
  });

  it("1294-S7 each Ride counts once and only c is downloaded", async () => {
    const store = memoryRideFileStore();
    record(store, "a", at("2026-12-14"), efforts([[210, 2]]));
    record(store, "b", at("2026-12-15"), efforts([[210, 3]]));
    const rides = await summaries(store, { a: 1, b: 2 });
    const remote = memoryRideFileStore();
    record(remote, "c", at("2026-12-15", "15:00"), efforts([[210, 4]]));
    const cLines = await remote.read("c");
    const asked: string[] = [];
    const accountRides = [
      ...rides.filter((r) => r.id === "a"),
      ...rides
        .filter((r) => r.id === "b")
        .map((r) => ({
          ...r,
          id: importedServerId("b"),
        })),
      ...(await listRides(remote)).map((r) => ({ ...r, load: 4 })),
    ];
    const b = await trainingBaseline({
      today: TODAY,
      ftp: 200,
      rides,
      store,
      accountRides,
      download: async (id) => {
        asked.push(id);
        return id === "c" ? cLines : null;
      },
    });
    expect(asked).toEqual(["c"]);
    expect(b.weeks[5]?.load).toBe(7);
    expect(b.weeks[5]?.zones?.[3]).toBe(9);
  });

  it("1294-S8 an account Ride that cannot be downloaded counts its load only", async () => {
    const store = memoryRideFileStore();
    const remote = memoryRideFileStore();
    record(remote, "x", at("2026-12-15"), efforts([[210, 4]]));
    const accountRides = (await listRides(remote)).map((r) => ({
      ...r,
      load: 40,
    }));
    const b = await trainingBaseline({
      today: TODAY,
      ftp: 200,
      rides: [],
      store,
      accountRides,
      download: noDownload,
    });
    expect(b.weeks[5]?.load).toBe(40);
    expect(b.weeks[5]?.zones).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(b.weeks[5]?.notAvailable).toBe(1);
  });

  it("1294-S10 power 0 counts in Z1", async () => {
    const store = memoryRideFileStore();
    record(store, "r1", at("2026-12-15"), efforts([[0, 1]]));
    const rides = await summaries(store, {});
    const b = await trainingBaseline({ today: TODAY, ftp: 200, rides, store });
    expect(b.weeks[5]?.zones?.[0]).toBe(1);
  });

  it("1294-S8 a stored Ride that cannot be read counts its load only", async () => {
    const store = memoryRideFileStore();
    record(store, "r1", at("2026-12-15"), efforts([[210, 3]]));
    store.file("bad").append("{}");
    const rides = (await summaries(store, { r1: 5 })).map((r) => ({
      ...r,
      id: "bad",
      load: 7,
    }));
    const b = await trainingBaseline({ today: TODAY, ftp: 200, rides, store });
    expect(b.weeks[5]?.load).toBe(7);
    expect(b.weeks[5]?.notAvailable).toBe(1);
  });
});
