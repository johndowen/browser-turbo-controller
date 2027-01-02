import { expect, it, vi } from "vitest";
import { calendarListRange, fetchCalendarRange } from "./calendarRange.js";

it("1094-S4 the Calendar range module still reads the account's answer", async () => {
  const got = await fetchCalendarRange(
    async () => new Response(JSON.stringify({ rides: [], plans: [] })),
    "t",
    "2026-11-30",
    "2026-12-13",
    0,
  );
  expect(got.rides).toEqual([]);
});

it("2404-S3 calendarListRange ends 36500 days after today", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 2, 12));
  try {
    expect(calendarListRange()).toEqual(["1926-11-27", "2126-10-09"]);
  } finally {
    vi.useRealTimers();
  }
});

it("2485-S1 the Calendar range keeps a Ride's well-formed blocks and drops bad ones", async () => {
  const T = Date.UTC(2026, 11, 1, 8);
  const S = {
    name: "Ramp",
    startedAt: T,
    durationSeconds: 25,
    load: 5,
    loadSource: "power",
    plannedLoad: 4,
    outdoor: false,
    averagePower: 110,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [{ percentOfFtp: 55, zone: 1 }],
  };
  const four = [
    { seconds: 10, fromPercent: 40, toPercent: 67 },
    { seconds: 5, fromPercent: 95, toPercent: 95 },
    { seconds: 5, fromPercent: 50, toPercent: 50 },
    { seconds: 5, fromPercent: 62, toPercent: 62 },
  ];
  const one = { seconds: 1, fromPercent: 50, toPercent: 50 };
  const xs: unknown[] = [
    four,
    [{ ...one, zone: 3 }],
    [one, { ...one, seconds: 0 }],
    [one, { ...one, fromPercent: "50" }],
    [{ seconds: 1, fromPercent: 50 }],
    [one, null],
    [],
    "blocks",
  ];
  const rides = xs.map((blocks, i) => ({
    id: `r${i}`,
    name: "Ramp",
    startedAt: T,
    durationSeconds: 25,
    load: 5,
    summary: { ...S, blocks },
  }));
  const got = (
    await fetchCalendarRange(
      async () => new Response(JSON.stringify({ rides, plans: [] })),
      "t",
      "2026-12-01",
      "2026-12-01",
      0,
    )
  ).rides;
  expect(got[0]).toStrictEqual({ id: "r0", ...S, blocks: four });
  expect(got[1]?.blocks).toStrictEqual([one]);
  for (const r of got.slice(2)) expect("blocks" in r).toBe(false);
  expect(got[7]).toStrictEqual({ id: "r7", ...S });
});
