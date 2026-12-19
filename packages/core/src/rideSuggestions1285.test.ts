import { describe, expect, it } from "vitest";
import type { PlannedWorkout } from "./plannedWorkouts.js";
import {
  averageDailyLoad,
  type SuggestionRide,
  suggestRides,
  usualDailyLoad,
} from "./rideSuggestions.js";
import type { PlanWeek } from "./trainingPlan.js";

const today = "2030-01-16";
const pad = (n: number) => String(n).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2030, 0, 16 + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const ride = (offset: number, load: number, z4 = 0.05): SuggestionRide => ({
  date: day(offset),
  load,
  seconds: 3600,
  z4plusShare: z4,
});
const steady = (z4 = 0.05) =>
  Array.from({ length: 28 }, (_, i) => ride(-(i + 1), 80, z4));

const E60 = "-60m 70%";
const E70 = "-70m 70%";
const E90 = "-90m 70%";
const E100 = "-100m 70%";
const E110 = "-110m 70%";
const TEMPO = "-75m 85%";
const Z1 = "-40m 55%";
const THRESHOLD =
  "-10m 55%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-4m 50%\n-8m 98%\n-5m 50%";

const plan = (date: string, name: string, text: string): PlannedWorkout => ({
  date,
  name,
  text,
  load: null,
});
const week = (z4plusShare = 0.05, start = "2030-01-14"): PlanWeek => ({
  week: 1,
  start,
  targetLoad: 500,
  emphasis: "build",
  retest: false,
  z4plusShare,
});
const noPlans: PlannedWorkout[] = [];
const noLibrary: { name: string; text: string }[] = [];
const oneWeek: PlanWeek[] | null = [week()];
const base = {
  today,
  ftp: 250,
  form: 10,
  plans: noPlans,
  rides: steady(),
  library: noLibrary,
  outline: oneWeek,
};
const hard = (s: { mainZone: { id: string } }) =>
  ["Z4", "Z5", "Z6", "Z7"].includes(s.mainZone.id);

describe("1285 ride suggestions", () => {
  it("1285-S1 three suggestions follow the plan, today first, then upcoming, then past", () => {
    const r = suggestRides({
      ...base,
      plans: [
        plan(today, "Threshold 4x8", THRESHOLD),
        plan(day(-1), "Past", E90),
        plan(day(1), "Soon", E100),
        plan(day(3), "Later", TEMPO),
      ],
    });
    expect(r.map((s) => s.name)).toEqual(["Threshold 4x8", "Soon", "Later"]);
    for (const s of r) {
      expect(typeof s.load).toBe("number");
      expect(s.reason.length).toBeGreaterThan(0);
      expect(s.reason).not.toContain("\n");
    }
  });

  it("1285-S2 two hard days in a row give only easy suggestions below the usual load and the 4-day load", () => {
    const rides = [
      ride(-1, 150, 0),
      ride(-2, 114, 0.8),
      ...Array.from({ length: 26 }, (_, i) => ride(-(i + 3), 76, 0)),
    ];
    const u = usualDailyLoad(rides, today);
    expect(averageDailyLoad(rides, today)).toBeCloseTo(80, 5);
    const r = suggestRides({
      ...base,
      outline: null,
      rides,
      library: [
        { name: "Thr", text: THRESHOLD },
        { name: "Tempo", text: TEMPO },
        { name: "E60", text: E60 },
        { name: "E70", text: E70 },
        { name: "Spin", text: Z1 },
        { name: "E110", text: E110 },
      ],
    });
    expect(r.map((s) => s.name)).toEqual(["Spin"]);
    for (const s of r) {
      expect(["Z1", "Z2"]).toContain(s.mainZone.id);
      expect(s.load).toBeLessThan(u);
      expect(s.reason).toContain("two hard days in a row");
    }
  });

  it("1285-S5 High risk Form drops the hard session and prefers easy plan Workouts", () => {
    const r = suggestRides({
      ...base,
      form: -35,
      plans: [
        plan(today, "Threshold 4x8", THRESHOLD),
        plan(day(1), "Easy plan", E70),
        plan(day(2), "Easy plan 2", E60),
      ],
      library: [{ name: "Spin", text: Z1 }],
    });
    expect(r.map((s) => s.name)).not.toContain("Threshold 4x8");
    expect(r.map((s) => s.name)).toEqual(["Easy plan", "Easy plan 2", "Spin"]);
    for (const s of r) {
      expect(["Z1", "Z2"]).toContain(s.mainZone.id);
      expect(s.load).toBeLessThan(80);
    }
    expect(r[0]?.reason).toContain("High risk");
  });

  const hardLibrary = [
    { name: "T1", text: THRESHOLD },
    { name: "T2", text: THRESHOLD },
    { name: "T3", text: THRESHOLD },
    { name: "E90", text: E90 },
    { name: "E100", text: E100 },
    { name: "E110", text: E110 },
  ];
  it.each([-20, 0])(
    "1285-S6 at most one hard suggestion at form %s",
    (form) => {
      const r = suggestRides({
        ...base,
        outline: null,
        form,
        library: hardLibrary,
      });
      expect(r).toHaveLength(3);
      expect(r.filter(hard).length).toBeLessThanOrEqual(1);
    },
  );

  it("1285-S7 a Threshold-and-above share behind the plan puts the Z4 session first", () => {
    const r = suggestRides({
      ...base,
      form: 25,
      outline: [week(0.2)],
      plans: [
        plan(day(1), "Endurance", E100),
        plan(day(3), "Threshold 4x8", THRESHOLD),
      ],
    });
    expect(hard(r[0] ?? { mainZone: { id: "" } })).toBe(true);
    expect(r[0]?.reason).toContain("Threshold-and-above");
    expect(r[0]?.reason).toContain("behind");
  });

  const library = [
    { name: "E60", text: E60 },
    { name: "E90", text: E90 },
    { name: "E100", text: E100 },
    { name: "E110", text: E110 },
    { name: "Thr", text: THRESHOLD },
    { name: "Tempo", text: TEMPO },
  ];
  const nearUsual = (r: { load: number }[]) => {
    expect(r).toHaveLength(3);
    for (const s of r) expect(Math.abs(s.load - 80)).toBeLessThanOrEqual(16);
    const gaps = r.map((s) => Math.abs(s.load - 80));
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
  };
  it("1285-S8 without a plan three library Workouts sit within 20% of the usual load", () => {
    nearUsual(suggestRides({ ...base, outline: null, library }));
  });

  it("1285-S9 a goal that starts next Monday applies the no-plan rule", () => {
    nearUsual(
      suggestRides({ ...base, outline: [week(0.05, "2030-01-21")], library }),
    );
  });

  it("1285-S10 with no plan today the other plan days come upcoming first, one hard at most", () => {
    const r = suggestRides({
      ...base,
      form: 0,
      rides: steady().filter((r) => r.date !== day(-1)),
      plans: [
        plan(day(-1), "Past", E90),
        plan(day(1), "Hard A", THRESHOLD),
        plan(day(2), "Hard B", THRESHOLD),
        plan(day(3), "Easy", E100),
      ],
    });
    expect(r.map((s) => s.name)).toEqual(["Hard A", "Easy", "Past"]);
    expect(r.filter(hard).length).toBeLessThanOrEqual(1);
  });

  it("1285-S11 one other plan Workout is followed by the library Workout closest to the usual load", () => {
    const r = suggestRides({
      ...base,
      plans: [plan(today, "Today", E90), plan(day(2), "Other", E110)],
      library: [
        { name: "E60", text: E60 },
        { name: "Near", text: E100 },
        { name: "Z1", text: Z1 },
      ],
    });
    expect(r.map((s) => s.name)).toEqual(["Today", "Other", "Near"]);
  });

  it("1285-S12 usual and average load leave today's Ride out", () => {
    const rides = [
      ride(-1, 40),
      ride(-5, 60),
      ride(-9, 100),
      ride(-20, 200),
      ride(0, 500),
    ];
    expect(usualDailyLoad(rides, today)).toBe(80);
    expect(averageDailyLoad(rides, today)).toBeCloseTo(400 / 28, 5);
  });
});
