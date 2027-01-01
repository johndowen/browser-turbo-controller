// biome-ignore-all lint/style/noNonNullAssertion: indexed access is known present here; checked by tests
import { describe, expect, it } from "vitest";
import {
  dailyLoads,
  fitnessSeries,
  type PlannedWorkout,
  type RideSummary,
  trainingCalendar,
} from "./index.js";
import { earlierDay } from "./trainingCalendar.js";

const at = (y: number, m: number, d: number, h = 8) =>
  new Date(y, m - 1, d, h).getTime();
const ride = (
  id: string,
  startedAt: number,
  load: number | null,
  outdoor = false,
): RideSummary => ({
  outdoor,
  loadSource: outdoor ? "heart rate" : "power",
  id,
  name: id,
  startedAt,
  durationSeconds: 3600,
  load,
  plannedLoad: null,
  averagePower: 150,
  averageHeartRate: 140,
  distanceMeters: 30000,
  powerGraph: [],
});
const plan = (date: string, load: number | null): PlannedWorkout => ({
  date,
  name: `Plan ${date}`,
  text: "10m 50%",
  load,
});

const today = "2026-11-11";
const rides = [
  ride("a", at(2026, 10, 14), 60),
  ride("b", at(2026, 10, 14, 18), 20),
  ride("c", at(2026, 10, 21), 80, true),
  ride("d", at(2026, 11, 3), 120),
  ride("e", at(2026, 11, 9), null),
];
const plans = [
  plan("2026-10-14", 100),
  plan("2026-10-28", 90),
  plan("2026-11-03", 60),
  plan("2026-11-09", null),
  plan("2026-11-11", 70),
  plan("2026-11-13", 90),
  plan("2026-11-24", 50),
];
const start = { date: "2026-10-01", fitness: 20, fatigue: 25 };

describe.each([
  ["no starting form", undefined],
  ["a starting form", start],
])("trainingCalendar with %s", (_, st) => {
  const input = { rides, plans, today, start: st };
  const tc = trainingCalendar(input);

  it("lists the Calendar weeks newest first with all seven days", () => {
    const starts = tc.weeks.map((w) => w.weekStart);
    expect(starts[0]).toBe("2026-11-09");
    expect(starts).toEqual([...starts].sort().reverse());
    expect(tc.weeks.every((w) => w.days.length === 7)).toBe(true);
    const week = tc.weeks.find((w) => w.weekStart === "2026-11-02")!;
    expect(week.rideCount).toBe(1);
    expect(week.durationSeconds).toBe(3600);
    expect(week.distanceMeters).toBe(30000);
    expect(week.load).toBe(120);
  });

  it("links each plan to the Rides of its date in date order", () => {
    expect(tc.links.map((l) => l.plan?.date)).toEqual(plans.map((p) => p.date));
    expect(tc.links[0]!.rides.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("projects every week from the earliest to the latest Ride or plan", () => {
    expect(tc.projections.map((w) => w.weekStart)[0]).toBe("2026-11-23");
    expect(tc.projections.at(-1)!.weekStart).toBe("2026-10-12");
    const week = tc.projections.find((w) => w.weekStart === "2026-11-09")!;
    expect(week.plannedLoad).toBe(160);
    expect(week.riddenLoad).toBe(0);
  });

  it("gives the Fitness series the Fitness chart draws", () => {
    expect(tc.series).toEqual(
      fitnessSeries({ loads: dailyLoads(rides), finalDay: today, start: st }),
    );
  });

  it("agrees between the Calendar's Fitness and the series", () => {
    const week = tc.weeks.find((w) => w.weekStart === "2026-11-09")!;
    const day = tc.series.find((d) => d.date === today)!;
    expect(week.fitness!.fitness).toBe(day.fitness);
    expect(week.fitness!.fatigue).toBe(day.fatigue);
    expect(week.fitness!.form).toBe(day.form);
    const done = tc.weeks.find((w) => w.weekStart === "2026-11-02")!;
    expect(done.fitness!.fitness).toBe(
      tc.series.find((d) => d.date === "2026-11-08")!.fitness,
    );
  });

  it("projects the weekly figures from the same days as the series", () => {
    const week = tc.projections.find((w) => w.weekStart === "2026-11-09")!;
    const day = tc.projectedSeries.find((d) => d.date === "2026-11-15")!;
    expect(week.projected).toEqual({
      fitness: day.fitness,
      fatigue: day.fatigue,
      form: day.form,
    });
  });
});

describe("trainingCalendar cases", () => {
  const tc = trainingCalendar({ rides, plans, today });
  const link = (date: string) => tc.links.find((l) => l.plan?.date === date)!;

  it("a Ride replaces its date's plan and gives the percent achieved", () => {
    expect(link("2026-11-03").status).toBe("achieved");
    expect(link("2026-11-03").percent).toBe(200);
    expect(link("2026-10-14").percent).toBe(80);
  });

  it("counts Outdoor Rides in the days and the Load", () => {
    const week = tc.weeks.find((w) => w.weekStart === "2026-10-19")!;
    expect(week.load).toBe(80);
    expect(week.days[2]!.rides.map((r) => r.id)).toEqual(["c"]);
  });

  it("shows Not ridden for a past plan and Planned from today", () => {
    expect(link("2026-10-28").status).toBe("not ridden");
    expect(link("2026-11-11").status).toBe("planned");
    expect(link("2026-11-13").percent).toBeNull();
  });

  it("has no percent when the planned Load is unknown (no FTP)", () => {
    expect(link("2026-11-09").status).toBe("achieved");
    expect(link("2026-11-09").percent).toBeNull();
    const noFtp = trainingCalendar({
      rides,
      plans: plans.map((p) => ({ ...p, load: null })),
      today,
    });
    expect(noFtp.projections.every((w) => w.plannedLoad === 0)).toBe(true);
    expect(noFtp.links.every((l) => l.percent === null)).toBe(true);
  });

  it("puts days with no Ride and no plan in the week as empty", () => {
    const day = tc.weeks[0]!.days[1]!;
    expect(day.rides).toEqual([]);
    expect(day.plan).toBeNull();
    expect(day.status).toBeNull();
  });

  it("is empty with nothing, and projects plans without Rides", () => {
    const none = trainingCalendar({ rides: [], plans: [], today });
    expect([none.weeks, none.projections, none.series]).toEqual([[], [], []]);
    const onlyPlans = trainingCalendar({
      rides: [],
      plans: [plan("2026-11-12", 50)],
      today,
    });
    expect(onlyPlans.weeks.map((w) => w.weekStart)).toEqual(["2026-11-09"]);
    expect(onlyPlans.weeks[0]?.days[3]?.plan?.load).toBe(50);
    expect(onlyPlans.projections.map((w) => w.plannedLoad)).toEqual([50]);
  });

  it("lists the horizon weeks from the Monday after today, with plan status and projection", () => {
    const tc = trainingCalendar({
      rides: [],
      plans: [plan("2026-11-12", 50)],
      today,
      horizonWeeks: 3,
    });
    expect(tc.horizon.map((w) => w.weekStart)).toEqual([
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
    const first = tc.horizon[0]!;
    expect(first.weekStart).toBe("2026-11-16");
    expect(first.days).toHaveLength(7);
    expect(first.projection).toBeNull();
    expect(first.isProjected).toBe(true);
    expect(trainingCalendar({ rides: [], plans: [], today }).horizon).toEqual(
      [],
    );
  });
});

describe("earlierDay", () => {
  it("returns the earlier of two ISO dates", () => {
    expect(earlierDay("2026-03-01", "2026-03-02")).toBe("2026-03-01");
    expect(earlierDay("2026-03-02", "2026-03-01")).toBe("2026-03-01");
  });
  it("returns the date when both are equal", () => {
    expect(earlierDay("2026-03-01", "2026-03-01")).toBe("2026-03-01");
  });
  it("compares across months and years", () => {
    expect(earlierDay("2026-02-28", "2026-10-01")).toBe("2026-02-28");
    expect(earlierDay("2027-01-01", "2026-12-31")).toBe("2026-12-31");
  });
});

describe("the current week is always a Calendar week once there are Rides", () => {
  it("shows this week first even when the newest Ride is from an earlier week", () => {
    const { weeks } = trainingCalendar({
      rides: [
        {
          id: "r1",
          name: "Old",
          startedAt: new Date(2030, 0, 2, 8).getTime(),
          durationSeconds: 3600,
          load: 50,
          plannedLoad: null,
          averagePower: 150,
          averageHeartRate: null,
          distanceMeters: null,
          powerGraph: [],
          outdoor: false,
          loadSource: "power",
        },
      ],
      plans: [],
      today: "2030-01-16",
    });
    expect(weeks[0]?.weekStart).toBe("2030-01-14");
    expect(weeks[0]?.rideCount).toBe(0);
  });
});

describe("trainingCalendar forecast", () => {
  const rides = [
    ride("a", at(2026, 11, 5), 80),
    ride("b", at(2026, 11, 9), 60),
  ];
  it("agrees with the Calendar's projected value for each planned day", () => {
    const tc = trainingCalendar({
      rides,
      plans: [plan("2026-11-13", 70), plan("2026-11-20", 90)],
      today,
    });
    expect(tc.forecast.at(-1)?.date).toBe("2026-12-11");
    for (const d of tc.projectedSeries)
      expect(tc.forecast.find((f) => f.date === d.date)).toEqual(d);
  });
  it("decays from today with no Planned Workouts", () => {
    const tc = trainingCalendar({ rides, plans: [], today });
    const todayDay = tc.forecast.find((d) => d.date === today);
    const later = tc.forecast.at(-1);
    expect(later?.fitness).toBeLessThan(todayDay?.fitness ?? 0);
    expect(tc.forecast.find((d) => d.date === today)).toEqual(tc.series.at(-1));
  });
});

describe("2404 coming weeks", () => {
  it("2404-S1 coming holds every planned week after this one, latest first", () => {
    const { coming, weeks } = trainingCalendar({ rides, plans, today });
    expect(coming?.map((w) => w.weekStart)).toEqual([
      "2026-11-23",
      "2026-11-16",
    ]);
    for (const w of coming ?? []) {
      expect(w.days).toHaveLength(7);
      expect(w.rideCount).toBe(0);
      expect(w.load).toBe(0);
      expect(w.fitness).toBeNull();
      expect(w.isProjected).toBe(true);
    }
    expect(coming?.[0]?.days[1]?.plan?.date).toBe("2026-11-24");
    expect(weeks[0]?.weekStart).toBe("2026-11-09");
  });

  it("2404-S2 a far plan with no rides lists the weeks between; this week only lists none", () => {
    const far = trainingCalendar({
      rides: [],
      plans: [plan("2026-11-30", 50)],
      today,
    });
    expect(far.coming?.map((w) => w.weekStart)).toEqual([
      "2026-11-30",
      "2026-11-23",
      "2026-11-16",
    ]);
    expect(far.weeks).toEqual([]);
    const near = trainingCalendar({
      rides: [],
      plans: [plan("2026-11-12", 50)],
      today,
    });
    expect(near.coming).toEqual([]);
  });
});
