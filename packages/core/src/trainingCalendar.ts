import type { RideSummary } from "./analysis.js";
import {
  dailyLoads,
  type FitnessDay,
  type FitnessInput,
  fitnessSeries,
  localDay,
} from "./fitness.js";
import type { PlannedWorkout } from "./plannedWorkouts.js";

export type TrainingPlanStatus = "achieved" | "not ridden" | "planned";

export interface TrainingDay {
  readonly date: string;
  readonly rides: readonly RideSummary[];
  readonly plan: PlannedWorkout | null;
  readonly status: TrainingPlanStatus | null;
  readonly percent: number | null;
}

export interface TrainingWeek {
  readonly weekStart: string;
  readonly days: readonly TrainingDay[];
  readonly rideCount: number;
  readonly durationSeconds: number;
  readonly distanceMeters: number;
  readonly load: number;
  readonly isProjected: boolean;
  readonly fitness: {
    readonly fitness: number;
    readonly fatigue: number;
    readonly form: number;
    readonly ramp: number;
  } | null;
}

export interface TrainingHorizonWeek {
  readonly weekStart: string;
  readonly days: readonly TrainingDay[];
  readonly isProjected: boolean;
  readonly projection: TrainingProjection | null;
}

export interface TrainingProjection {
  readonly weekStart: string;
  readonly plannedLoad: number;
  readonly riddenLoad: number;
  readonly projected: {
    readonly fitness: number;
    readonly fatigue: number;
    readonly form: number;
  } | null;
}

export interface TrainingCalendarInput {
  readonly rides: readonly RideSummary[];
  readonly plans: readonly PlannedWorkout[];
  readonly today: string;
  readonly start?: FitnessInput["start"];
  readonly horizonWeeks?: number;
  readonly comingThrough?: string;
}

export interface TrainingCalendar {
  readonly weeks: readonly TrainingWeek[];
  readonly coming: readonly TrainingWeek[];
  readonly projections: readonly TrainingProjection[];
  readonly horizon: readonly TrainingHorizonWeek[];
  readonly links: readonly TrainingDay[];
  readonly series: readonly FitnessDay[];
  readonly projectedSeries: readonly FitnessDay[];
  readonly forecast: readonly FitnessDay[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (key: string) => {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const earlierDay = (a: string, b: string): string => (a <= b ? a : b);

const addDays = (key: string, n: number) => {
  const d = parseKey(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
const mondayOf = (key: string) =>
  addDays(key, -((parseKey(key).getDay() + 6) % 7));

const FORECAST_DAYS = 30;

export function trainingCalendar(
  input: TrainingCalendarInput,
): TrainingCalendar {
  const { rides, plans, today, start, horizonWeeks = 0, comingThrough } = input;
  const byDay = new Map<string, RideSummary[]>();
  for (const r of [...rides].sort((a, b) => a.startedAt - b.startedAt)) {
    const day = localDay(r.startedAt);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  const ridden = dailyLoads(rides);
  const planByDate = new Map(plans.map((p) => [p.date, p]));

  const dayOf = (date: string): TrainingDay => {
    const dayRides = byDay.get(date) ?? [];
    const plan = planByDate.get(date) ?? null;
    if (plan === null)
      return { date, rides: dayRides, plan, status: null, percent: null };
    if (dayRides.length === 0)
      return {
        date,
        rides: dayRides,
        plan,
        status: date < today ? "not ridden" : "planned",
        percent: null,
      };
    return {
      date,
      rides: dayRides,
      plan,
      status: "achieved",
      percent:
        plan.load === null || plan.load <= 0
          ? null
          : ((ridden.get(date) ?? 0) / plan.load) * 100,
    };
  };

  const horizonOf = (
    projections: readonly TrainingProjection[],
  ): TrainingHorizonWeek[] =>
    Array.from({ length: horizonWeeks }, (_, w) => {
      const weekStart = addDays(mondayOf(today), (w + 1) * 7);
      return {
        weekStart,
        days: Array.from({ length: 7 }, (_, i) => dayOf(addDays(weekStart, i))),
        isProjected: addDays(weekStart, 6) >= today,
        projection: projections.find((p) => p.weekStart === weekStart) ?? null,
      };
    });

  const lastPlan = [
    ...planByDate.keys(),
    ...(comingThrough ? [comingThrough] : []),
  ]
    .sort()
    .pop();
  const thisMonday = mondayOf(today);
  const coming: TrainingWeek[] = [];
  if (lastPlan !== undefined)
    for (
      let monday = mondayOf(lastPlan);
      monday > thisMonday;
      monday = addDays(monday, -7)
    ) {
      const days = Array.from({ length: 7 }, (_, i) =>
        dayOf(addDays(monday, i)),
      );
      const weekRides = days.flatMap((d) => d.rides);
      coming.push({
        weekStart: monday,
        days,
        rideCount: weekRides.length,
        durationSeconds: weekRides.reduce((n, r) => n + r.durationSeconds, 0),
        distanceMeters: weekRides.reduce(
          (n, r) => n + (r.distanceMeters ?? 0),
          0,
        ),
        load: weekRides.reduce((n, r) => n + (r.load ?? 0), 0),
        isProjected: true,
        fitness: null,
      });
    }

  const links = [...plans]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => dayOf(p.date));

  const dates = [...byDay.keys(), ...planByDate.keys()].sort();
  const rideDates = [...byDay.keys()].sort();
  const series = fitnessSeries({ loads: ridden, finalDay: today, start });
  if (dates.length === 0)
    return {
      weeks: [],
      coming,
      projections: [],
      horizon: horizonOf([]),
      links,
      series,
      projectedSeries: [],
      forecast: [],
    };

  const projectedLoads = new Map<string, number>(ridden);
  for (const [date, plan] of planByDate)
    if (date >= today && !byDay.has(date))
      projectedLoads.set(date, plan.load ?? 0);
  const projectedFinal = addDays(mondayOf(dates[dates.length - 1] ?? today), 6);
  const projectedSeries = fitnessSeries({
    loads: projectedLoads,
    finalDay: projectedFinal,
    start,
  });
  const forecast = fitnessSeries({
    loads: projectedLoads,
    finalDay: addDays(today, FORECAST_DAYS),
    start,
  });
  const projectedByDay = new Map(projectedSeries.map((d) => [d.date, d]));

  const oldest = mondayOf(dates[0] ?? today);
  const projections: TrainingProjection[] = [];
  for (
    let monday = mondayOf(dates[dates.length - 1] ?? today);
    monday >= oldest;
    monday = addDays(monday, -7)
  ) {
    let plannedLoad = 0;
    let riddenLoad = 0;
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i);
      plannedLoad += planByDate.get(date)?.load ?? 0;
      riddenLoad += ridden.get(date) ?? 0;
    }
    const end = projectedByDay.get(addDays(monday, 6));
    projections.push({
      weekStart: monday,
      plannedLoad,
      riddenLoad,
      projected: end
        ? { fitness: end.fitness, fatigue: end.fatigue, form: end.form }
        : null,
    });
  }

  const newestRide = rideDates[rideDates.length - 1];
  const newest = [mondayOf(newestRide ?? today), mondayOf(today)].reduce(
    (a, b) => (a.localeCompare(b) >= 0 ? a : b),
  );
  const rideFinal = earlierDay(addDays(newest, 6), today);
  const calSeries = new Map(
    fitnessSeries({ loads: ridden, finalDay: rideFinal, start }).map((d) => [
      d.date,
      d,
    ]),
  );
  const weeks: TrainingWeek[] = [];
  for (let monday = newest; monday >= oldest; monday = addDays(monday, -7)) {
    const days = Array.from({ length: 7 }, (_, i) => dayOf(addDays(monday, i)));
    const sunday = addDays(monday, 6);
    const end = calSeries.get(earlierDay(sunday, today));
    const dayBefore = addDays(monday, -1);
    const startsLater =
      start !== undefined && start.date <= rideFinal && start.date > dayBefore;
    const before =
      calSeries.get(dayBefore)?.fitness ?? (startsLater ? start.fitness : 0);
    const weekRides = days.flatMap((d) => d.rides);
    weeks.push({
      weekStart: monday,
      days,
      rideCount: weekRides.length,
      durationSeconds: weekRides.reduce((n, r) => n + r.durationSeconds, 0),
      distanceMeters: weekRides.reduce(
        (n, r) => n + (r.distanceMeters ?? 0),
        0,
      ),
      load: weekRides.reduce((n, r) => n + (r.load ?? 0), 0),
      isProjected: sunday >= today,
      fitness: end
        ? {
            fitness: end.fitness,
            fatigue: end.fatigue,
            form: end.form,
            ramp: end.fitness - before,
          }
        : null,
    });
  }
  return {
    weeks,
    coming,
    projections,
    horizon: horizonOf(projections),
    links,
    series,
    projectedSeries,
    forecast,
  };
}
