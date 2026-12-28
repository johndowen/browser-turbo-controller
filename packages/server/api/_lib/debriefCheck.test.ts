import assert from "node:assert/strict";
import { test } from "node:test";
import type { RideFacts } from "@turbo/core";

const mod = await import("./debriefCheck.js").catch(() => undefined);
const check = (a: object, f: RideFacts): boolean | undefined =>
  mod?.checkDebrief({ summary: "", takeaway: "", ...a }, f);

const NAMES = [
  "Active recovery",
  "Endurance",
  "Tempo",
  "Threshold",
  "VO2max",
  "Anaerobic",
  "Neuromuscular",
];
const zoneList = (n: number, seconds: Record<number, number>) =>
  ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"].slice(0, n).map((zone, i) => ({
    zone,
    name: NAMES[i] ?? "",
    seconds: seconds[i] ?? 0,
    percent: seconds[i] ?? 0,
  }));
const F: RideFacts = {
  rideTimeSeconds: 100,
  averagePowerWatts: 135,
  averageHeartRateBpm: 150,
  load: 2,
  powerZones: zoneList(7, { 1: 70, 2: 30 }),
  heartRateZones: zoneList(5, { 1: 100 }),
  bests: [
    { duration: "5 seconds", watts: 170, newBest: false },
    { duration: "1 minute", watts: 145, newBest: true },
  ],
  rideType: "tempo",
  built: ["aerobic endurance", "muscular endurance"],
  zone2Watts: { from: 112, to: 150 },
};
const A = {
  summary: "A tempo Ride of 1 minute 40 seconds: 30 seconds in Tempo.",
  bests: "Your best minute was 145 W.",
  built: "It built aerobic endurance and muscular endurance.",
  takeaway: "Rest tomorrow.",
};

test("2150-S1 a debrief true to the facts passes and a wrong one is refused", () => {
  assert.equal(check(A, F), true);
  assert.equal(
    check({ ...A, built: "Your best minute, 145 W, built VO2max." }, F),
    true,
  );
  assert.equal(
    check(
      { ...A, built: "Your endurance hours rose from 2 hours to 3 hours." },
      {
        ...F,
        lastFourWeeks: { rides: 4, hours: 5, enduranceHours: 3 },
        fourWeeksBefore: { rides: 4, hours: 4, enduranceHours: 2 },
      },
    ),
    true,
  );
  assert.equal(
    check(
      { ...A, summary: "A tempo Ride of 1 minute: 30 seconds in Tempo." },
      F,
    ),
    true,
  );
  const { bests: _bests, ...noBests } = A;
  assert.equal(check(noBests, F), false);
  for (const bad of [
    { bests: "  " },
    { summary: "A tempo Ride of 100 seconds: 30 seconds in Tempo." },
    { takeaway: "Rest for 70 minutes." },
    { bests: "Your best minute was 151 W." },
    { summary: "30 seconds in Endurance." },
    { takeaway: "Keep your cadence up." },
    { takeaway: "Spin at a high rpm." },
    { takeaway: "Work on leg speed." },
  ])
    assert.equal(check({ ...A, ...bad }, F), false, JSON.stringify(bad));
});

test("2150-S2 cadence must be quoted in rpm", () => {
  const f = { ...F, averageCadenceRpm: 88 };
  assert.equal(
    check(
      { ...A, built: "Smooth leg speed at 88 rpm built aerobic endurance." },
      f,
    ),
    true,
  );
  assert.equal(
    check({ ...A, built: "Smooth leg speed built aerobic endurance." }, f),
    false,
  );
});

test("2157-S1 debriefRefusal names the check that refused a debrief", () => {
  const refusal = (a: object) =>
    mod?.debriefRefusal({ summary: "", takeaway: "", ...a }, F);
  assert.equal(refusal(A), null);
  const { bests: _b, ...noBests } = A;
  const cases: [object, string][] = [
    [noBests, "part"],
    [{ ...A, bests: "  " }, "part"],
    [
      { summary: "A tempo Ride of 100 seconds: 30 seconds in Tempo." },
      "seconds",
    ],
    [{ takeaway: "Rest for 70 minutes." }, "minutes"],
    [{ bests: "Your best minute was 151 W." }, "number"],
    [{ summary: "30 seconds in Endurance." }, "zone"],
    [{ takeaway: "Keep your cadence up." }, "cadence"],
    [{ takeaway: "Spin at a high rpm." }, "cadence"],
    [{ takeaway: "Work on leg speed." }, "cadence"],
  ];
  for (const [change, want] of cases) {
    const a = change === noBests ? noBests : { ...A, ...change };
    assert.equal(refusal(a), want, JSON.stringify(change));
    assert.equal(check(a, F), false);
  }
  assert.equal(check(A, F), true);
});
