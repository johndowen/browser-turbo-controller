import { expect, it } from "vitest";
import type { Analysis } from "./index.js";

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

const step = (n: number, o: Record<string, unknown>) => ({
  step: n,
  skipped: false,
  seconds: 0,
  targetWatts: null,
  averageWatts: null,
  heldPercent: null,
  targetHeartRate: null,
  averageHeartRate: null,
  secondsOnHeartRateTarget: null,
  ...o,
});

it("1848-S1 builds the facts from allow-listed numbers", () => {
  expect(facts?.rideFacts?.(input)).toEqual({
    durationSeconds: 1200,
    load: 25,
    plannedLoad: 22,
    steps: [
      step(1, {
        seconds: 300,
        targetWatts: 150,
        averageWatts: 150,
        heldPercent: 100,
        averageHeartRate: 129,
      }),
      step(2, {
        seconds: 600,
        targetWatts: 250,
        averageWatts: 248,
        heldPercent: 99,
        averageHeartRate: 162,
      }),
      step(3, {
        seconds: 300,
        targetWatts: 181,
        averageWatts: 180,
        heldPercent: 100,
        targetHeartRate: 150,
        averageHeartRate: 150,
        secondsOnHeartRateTarget: 241,
      }),
      step(4, { skipped: true }),
    ],
    heartRateDriftPercent: 3.4,
    newBests: [{ label: "5 minutes", watts: 262 }],
    fitness: 42,
    fatigue: 55,
    form: -13,
    weakness: { seconds: 300, zone: "Z5" },
    powerZoneSeconds: null,
    heartRateZoneSeconds: null,
    rideBests: [],
  });
});

it("1848-S2 holds only the listed keys and no name, label, place or time", () => {
  const result = facts?.rideFacts?.(input);
  expect(Object.keys(result ?? {})).toEqual([
    "durationSeconds",
    "load",
    "plannedLoad",
    "steps",
    "heartRateDriftPercent",
    "newBests",
    "fitness",
    "fatigue",
    "form",
    "weakness",
    "powerZoneSeconds",
    "heartRateZoneSeconds",
    "rideBests",
  ]);
  expect(Object.keys(result?.steps[0] ?? {})).toEqual([
    "step",
    "skipped",
    "seconds",
    "targetWatts",
    "averageWatts",
    "heldPercent",
    "targetHeartRate",
    "averageHeartRate",
    "secondsOnHeartRateTarget",
  ]);
  expect(JSON.stringify(result)).not.toMatch(
    /Sam|Tuesday|Warm up|Hold 150|lat|example\.com|1766000000000/,
  );
});

it("1848-S3 gives null for what is missing", () => {
  const bare: Analysis = {
    ...analysis,
    planned: null,
    loadDifference: null,
    laps: [],
  };
  expect(
    facts?.rideFacts?.({
      analysis: bare,
      durability: null,
      newBests: [],
      day: null,
      weakness: null,
    }),
  ).toEqual({
    durationSeconds: 1200,
    load: 25,
    plannedLoad: null,
    steps: [],
    heartRateDriftPercent: null,
    newBests: [],
    fitness: null,
    fatigue: null,
    form: null,
    weakness: null,
    powerZoneSeconds: null,
    heartRateZoneSeconds: null,
    rideBests: [],
  });
});

it("2131-S1 carries zone seconds and the bests the Ride set", () => {
  const hr = [
    ...Array(10).fill(120),
    ...Array(5).fill(170),
    ...Array(55).fill(150),
  ];
  const power = [
    ...Array(10).fill(100),
    ...Array(5).fill(300),
    ...Array(55).fill(200),
  ];
  const ridden = {
    durationSeconds: 70,
    averagePower: 200,
    normalizedPower: 200,
    variability: 1,
    intensityFactor: 1,
    load: 1,
    workKj: 14,
    workAboveFtpKj: 0,
    zoneSeconds: [60, 120, 30, 0, 0, 0, 0],
  };
  const ride: Analysis = {
    ...analysis,
    ridden,
    chart: {
      ...analysis.chart,
      time: power.map((_, i) => i),
      power,
      heartRate: hr,
      target: power.map(() => null),
    },
  };
  const base = {
    analysis: ride,
    durability: null,
    newBests: [],
    day: null,
    weakness: null,
  };
  const got = facts?.rideFacts?.({ ...base, thresholdHeartRate: 180 });
  expect(got?.powerZoneSeconds).toEqual([60, 120, 30, 0, 0, 0, 0]);
  expect(got?.heartRateZoneSeconds).toEqual([10, 55, 0, 5, 0]);
  expect(got?.rideBests).toEqual([
    { label: "5 seconds", watts: 300 },
    { label: "1 minute", watts: 208 },
  ]);
  expect(facts?.rideFacts?.(base)?.heartRateZoneSeconds).toBeNull();
});
