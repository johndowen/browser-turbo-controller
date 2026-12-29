import { expect, it } from "vitest";
import {
  type Analysis,
  analyseOutdoorRide,
  calculate,
  heartRateZoneOfBpm,
  readOutdoorRide,
  ZONES,
} from "./index.js";

const facts = await import("./rideFacts.js").catch(() => undefined);

const lap = (over: Record<string, unknown>) => ({
  kind: "step",
  stepIndex: null,
  label: "",
  skipped: false,
  startSecond: 0,
  sampleCount: 0,
  averagePower: null,
  averageHeartRate: null,
  averageTarget: null,
  targetAccuracy: null,
  heartRateTarget: null,
  secondsOnTarget: null,
  ...over,
});

const laps = [
  lap({
    stepIndex: 0,
    label: "Warm up with Sam",
    sampleCount: 300,
    averagePower: 150.4,
    averageHeartRate: 128.6,
    averageTarget: 150,
    targetAccuracy: 100.27,
  }),
  lap({
    stepIndex: 1,
    label: "Step 2",
    sampleCount: 540,
    averagePower: 247.6,
    averageHeartRate: 162.2,
    averageTarget: 250,
    targetAccuracy: 99.04,
  }),
  lap({
    kind: "manual",
    stepIndex: 1,
    label: "Lap (Step 2)",
    sampleCount: 60,
    averagePower: 251,
    averageHeartRate: 165,
    averageTarget: 250,
    targetAccuracy: 100.4,
  }),
  lap({
    stepIndex: 2,
    label: "Hold 150 bpm",
    sampleCount: 300,
    averagePower: 180.2,
    averageHeartRate: 149.5,
    averageTarget: 181,
    targetAccuracy: 99.56,
    heartRateTarget: { plannedBpm: 150, finalBpm: 152 },
    secondsOnTarget: 241,
  }),
  lap({ stepIndex: 3, label: "Step 4", skipped: true }),
  lap({
    kind: "cooldown",
    label: "Cool-down",
    sampleCount: 100,
    averagePower: 100,
  }),
];

const analysisFixture: unknown = {
  name: "Tuesday with Sam",
  ftp: 250,
  startedAt: 1766000000000,
  elapsedSeconds: 1300,
  ridden: { durationSeconds: 1200, load: 24.66 },
  planned: { durationSeconds: 1200, load: 22.04 },
  loadDifference: 2.62,
  averageHeartRate: 151.3,
  distanceMeters: 9000,
  laps,
  groups: [],
  gaps: [{ reason: "rider", from: 1, startSecond: 100, seconds: 20 }],
  chart: { time: [0], power: [150], heartRate: [129], target: [150] },
  outdoorLoad: null,
  gps: [{ lat: 51.5, lon: -0.12 }],
  email: "sam@example.com",
};

function isAnalysis(value: unknown): value is Analysis {
  return typeof value === "object" && value !== null && "laps" in value;
}

if (!isAnalysis(analysisFixture)) throw new Error("fixture");
const analysis: Analysis = analysisFixture;

const input = {
  analysis,
  durability: { ftp: 250, decoupling: 3.4, threshold: null },
  newBests: [{ label: "5 minutes", watts: 262 }],
  day: {
    date: "2025-12-17",
    load: 24.66,
    fitness: 41.6,
    fatigue: 55.2,
    form: -13.4,
  },
  weakness: {
    index: 2,
    seconds: 300,
    zoneId: "Z5",
    sentence: "Your 5-minute power is your weakest area: Z5 VO2 Max.",
  },
};

const base = {
  durability: null,
  newBests: [],
  day: null,
  weakness: null,
};

const withChart = (power: (number | null)[], hr: (number | null)[] = []) => {
  const watts = power.map((p) => p ?? 0);
  const ride: Analysis = {
    ...analysis,
    ftp: 200,
    planned: null,
    laps: [],
    ridden: calculate(watts, 200),
    chart: {
      time: power.map((_, i) => i),
      power,
      heartRate: power.map((_, i) => hr[i] ?? null),
      target: power.map(() => null),
    },
  };
  return ride;
};

it("2139-S1 builds the named facts with zones, bests, type and what it built", () => {
  const power = [...Array(30).fill(170), ...Array(70).fill(120)];
  const ride = withChart(
    power,
    power.map(() => 150),
  );
  const ridden = ride.ridden;
  const got = facts?.rideFacts?.({
    analysis: { ...ride, averageHeartRate: 150 },
    durability: null,
    newBests: [{ label: "1 minute", watts: 145 }],
    day: null,
    weakness: null,
    thresholdHeartRate: 170,
  });
  expect(Object.keys(got ?? {})).toEqual([
    "rideTimeSeconds",
    "averagePowerWatts",
    "averageHeartRateBpm",
    "load",
    "powerZones",
    "heartRateZones",
    "bests",
    "rideType",
    "built",
    "zone2Watts",
  ]);
  expect(got?.rideTimeSeconds).toBe(100);
  expect(got?.averagePowerWatts).toBe(135);
  expect(got?.averageHeartRateBpm).toBe(150);
  expect(got?.load).toBe(Math.round(ridden?.load ?? NaN));
  expect(got?.powerZones).toHaveLength(7);
  expect(got?.powerZones?.map((z) => z.zone)).toEqual(ZONES.map((z) => z.id));
  expect(got?.powerZones?.[1]).toEqual({
    zone: "Z2",
    name: "Endurance",
    seconds: 70,
    percent: 70,
  });
  expect(got?.powerZones?.[2]).toEqual({
    zone: "Z3",
    name: "Tempo",
    seconds: 30,
    percent: 30,
  });
  for (const i of [0, 3, 4, 5, 6])
    expect(got?.powerZones?.[i]).toMatchObject({ seconds: 0, percent: 0 });
  expect(got?.heartRateZones).toHaveLength(5);
  const hz = (heartRateZoneOfBpm(150, 170) ?? 0) - 1;
  got?.heartRateZones?.forEach((z, i) => {
    expect(z.name).toBe(ZONES[i]?.name);
    expect(z.seconds).toBe(i === hz ? 100 : 0);
    expect(z.percent).toBe(i === hz ? 100 : 0);
  });
  expect(got?.bests).toEqual([
    { duration: "5 seconds", watts: 170, newBest: false },
    { duration: "1 minute", watts: 145, newBest: true },
  ]);
  expect(got?.rideType).toBe("tempo");
  expect(got?.built).toEqual(["aerobic endurance", "muscular endurance"]);
  expect(got?.zone2Watts).toEqual({ from: 112, to: 150 });
});

const share = (zones: Record<number, number>, zeros = 0) => {
  const watts = [105, 130, 160, 190, 220, 260, 320];
  return [
    ...Array(zeros).fill(0),
    ...Object.entries(zones).flatMap(([z, n]) =>
      Array(n).fill(watts[Number(z) - 1]),
    ),
  ];
};

it("2139-S2 names the type of Ride from the pedalling seconds", () => {
  const typeOf = (zones: Record<number, number>, zeros = 0) =>
    facts?.rideFacts?.({
      ...base,
      analysis: withChart(share(zones, zeros)),
    })?.rideType;
  expect(typeOf({ 5: 10, 1: 30, 2: 60 })).toBe(
    "easy riding with repeated hard efforts",
  );
  expect(typeOf({ 6: 10, 3: 90 })).toBe("hard efforts");
  expect(typeOf({ 4: 20, 2: 80 })).toBe("threshold");
  expect(typeOf({ 3: 50, 2: 50 })).toBe("tempo");
  expect(typeOf({ 2: 60, 1: 40 })).toBe("endurance");
  expect(typeOf({ 1: 70, 2: 30 })).toBe("recovery");
  expect(typeOf({ 1: 50, 2: 40, 3: 10 })).toBe("mixed");
  expect(typeOf({ 2: 50 }, 50)).toBe("endurance");

  const hrOnly = withChart(Array(60).fill(null), Array(60).fill(100));
  const byHeart = facts?.rideFacts?.({
    ...base,
    analysis: { ...hrOnly, ridden: null },
    thresholdHeartRate: 170,
  });
  expect(byHeart?.rideType).toBe("recovery");
  expect(byHeart?.built).toEqual(["recovery"]);

  const none = facts?.rideFacts?.({
    ...base,
    analysis: withChart(Array(60).fill(null)),
  });
  for (const key of [
    "rideType",
    "built",
    "powerZones",
    "heartRateZones",
    "bests",
  ])
    expect(none).not.toHaveProperty(key);

  const text = JSON.stringify(facts?.rideFacts?.(input));
  expect(text).not.toMatch(
    /Sam|Tuesday|Warm up|Hold 150|lat|example\.com|1766000000000/,
  );
  expect(text).not.toContain("null");
});

it("2141-S2 cadence is averaged and given with each best", () => {
  const power = [...Array(30).fill(170), ...Array(70).fill(120)];
  const ride = withChart(
    power,
    power.map(() => 150),
  );
  const input = {
    durability: null,
    newBests: [{ label: "1 minute", watts: 145 }],
    day: null,
    weakness: null,
    thresholdHeartRate: 170,
  };
  const withCadence = (cadence?: (number | null)[]) => ({
    ...ride,
    averageHeartRate: 150,
    chart: { ...ride.chart, ...(cadence ? { cadence } : {}) },
  });
  const got = facts?.rideFacts?.({
    ...input,
    analysis: withCadence(power.map((_, i) => (i < 30 ? 90 : 80))),
  });
  expect(got?.averageCadenceRpm).toBe(83);
  expect(got?.bests).toEqual([
    { duration: "5 seconds", watts: 170, newBest: false, cadenceRpm: 90 },
    { duration: "1 minute", watts: 145, newBest: true, cadenceRpm: 85 },
  ]);
  for (const c of [undefined, power.map(() => null), power.map(() => 0)]) {
    const none = facts?.rideFacts?.({ ...input, analysis: withCadence(c) });
    expect(none).toBeDefined();
    expect(none && "averageCadenceRpm" in none).toBe(false);
    expect(none?.bests?.some((b) => "cadenceRpm" in b)).toBe(false);
  }
});

const four = await import("./fourWeeks.js").catch(() => undefined);
const DAY = 86_400_000;
const T = Date.parse("2026-12-20T08:00:00Z");
const fourRides = (
  cBands: Record<string, number> = { "140": 3600 },
  withD = true,
) => [
  {
    id: "a",
    startedAt: T - 1 * DAY,
    durationSeconds: 3600,
    powerBands: { "140": 1800, "200": 1800 },
  },
  {
    id: "b",
    startedAt: T - 10 * DAY,
    durationSeconds: 1800,
    powerBands: { "120": 1800 },
  },
  {
    id: "c",
    startedAt: T - 30 * DAY,
    durationSeconds: 7200,
    powerBands: cBands,
  },
  ...(withD
    ? [
        {
          id: "d",
          startedAt: T - 60 * DAY,
          durationSeconds: 3600,
          powerBands: {},
        },
      ]
    : []),
  { id: "r", startedAt: T, durationSeconds: 5400, powerBands: { "140": 5400 } },
];
const me = { id: "r", startedAt: T };
const s1Result = {
  last: { rides: 2, hours: 1.5, enduranceHours: 1 },
  before: { rides: 1, hours: 2, enduranceHours: 1 },
  enduranceBase: "steady",
};

it("2144-S1 the last four weeks against the four before, and the endurance base", () => {
  expect(four?.fourWeeksCompared?.(fourRides(), me, 200)).toEqual(s1Result);
});

it("2144-S2 growing, falling, no history and no FTP", () => {
  expect(
    four?.fourWeeksCompared?.(fourRides({ "140": 3000 }), me, 200)
      ?.enduranceBase,
  ).toBe("growing");
  expect(
    four?.fourWeeksCompared?.(fourRides({ "140": 4500 }), me, 200)
      ?.enduranceBase,
  ).toBe("falling");
  expect(
    four?.fourWeeksCompared?.(fourRides(undefined, false), me, 200),
  ).toBeNull();
  const none = four?.fourWeeksCompared?.(fourRides(), me, 0);
  expect(none).not.toBeNull();
  expect(none && "enduranceBase" in none).toBe(false);
  expect(none && "enduranceHours" in none.last).toBe(false);
  expect(none && "enduranceHours" in none.before).toBe(false);
});

it("2144-S3 the facts hold the three keys only with a comparison", () => {
  const power = Array(100).fill(120);
  const ride = withChart(
    power,
    power.map(() => 150),
  );
  const base = {
    analysis: ride,
    durability: null,
    newBests: [],
    day: null,
    weakness: null,
  };
  const got = facts?.rideFacts?.({
    ...base,
    fourWeeks: four?.fourWeeksCompared?.(fourRides(), me, 200),
  });
  expect(got?.lastFourWeeks).toEqual(s1Result.last);
  expect(got?.fourWeeksBefore).toEqual(s1Result.before);
  expect(got?.enduranceBase).toBe("steady");
  for (const fw of [null, undefined]) {
    const k = Object.keys(facts?.rideFacts?.({ ...base, fourWeeks: fw }) ?? {});
    expect(k).not.toContain("lastFourWeeks");
    expect(k).not.toContain("fourWeeksBefore");
    expect(k).not.toContain("enduranceBase");
  }
});

it("2150-S4 a change of 12.5% and 12.2% is steady", () => {
  for (const c of [3200, 4100])
    expect(
      four?.fourWeeksCompared?.(fourRides({ "140": c }), me, 200)
        ?.enduranceBase,
    ).toBe("steady");
});

it("2150-S5 only zone 2 counts as endurance", () => {
  const rides = fourRides().map((r) =>
    r.id === "a"
      ? { ...r, powerBands: { "140": 1800, "200": 1800, "100": 600, "0": 600 } }
      : r,
  );
  expect(four?.fourWeeksCompared?.(rides, me, 200)?.last.enduranceHours).toBe(
    1,
  );
});

const rideLine = JSON.stringify({
  type: "outdoor-ride",
  ts: 1700000000000,
  ride: {
    identity: "1700000000000:serial-1",
    startedAt: 1700000000000,
    samples: [0, 1000, 2000].map((d) => ({
      ts: 1700000000000 + d,
      power: 200,
      heartRate: null,
      cadence: null,
      speed: null,
      distance: null,
    })),
    summary: {
      durationSeconds: 3,
      elapsedSeconds: 3,
      averagePower: 200,
      averageHeartRate: null,
      averageCadence: null,
      maxPower: 200,
      maxHeartRate: null,
      averageSpeed: null,
      distanceMeters: null,
    },
    load: { load: 1, method: "power", ftp: 200, thresholdHeartRate: null },
  },
});
const routeLine = JSON.stringify({
  type: "outdoor-route",
  ts: 1700000000000,
  points: [
    [1700000000000, 51.5, -0.1],
    [1700000001000, 51.50001, -0.10002],
    [1700000002000, 51.50002, -0.10004],
  ],
});

it("2194-S3 a route is read into samples and never reaches the facts", () => {
  const ride = readOutdoorRide([rideLine, routeLine]);
  if (!ride) throw new Error("ride");
  expect(ride.samples.map((s) => ({ lat: s.lat, lng: s.lng }))).toEqual([
    { lat: 51.5, lng: -0.1 },
    { lat: 51.50001, lng: -0.10002 },
    { lat: 51.50002, lng: -0.10004 },
  ]);
  const text = JSON.stringify(
    facts?.rideFacts?.({ ...input, analysis: analyseOutdoorRide(ride) }),
  );
  expect(text).toBeDefined();
  for (const s of [
    '"lat"',
    '"lng"',
    "51.50001",
    "51.50002",
    "-0.10002",
    "-0.10004",
  ])
    expect(text).not.toContain(s);
});
