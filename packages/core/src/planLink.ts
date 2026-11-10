/**
 * Linking Planned Workouts to Rides by date alone (docs/adr/0008). Everything
 * here is worked out when asked and never stored. Days are local calendar days.
 */
import type { RideSummary } from "./analysis.js";
import {
  dailyLoads,
  type FitnessInput,
  fitnessSeries,
  localDay,
  type OutdoorRideLoad,
} from "./fitness.js";
import type { PlannedWorkout } from "./plannedWorkouts.js";

export type PlanRide = RideSummary | OutdoorRideLoad;

export type PlanStatus = "achieved" | "not ridden" | "planned";

export interface PlanLink {
  readonly plan: PlannedWorkout;
  /** Achieved: a Ride is on the date. Not ridden: the date is past with no Ride. Planned: today or later with no Ride. */
  readonly status: PlanStatus;
  /** The Rides of that date, earliest first; they take the plan's place on the Calendar. */
  readonly rides: readonly PlanRide[];
  /** Ridden Load ÷ planned Load × 100, possibly above 100; null unless achieved with a known, non-zero planned Load. */
  readonly percent: number | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (key: string) => {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOfDate = (key: string) => {
  const d = parseDate(key);
  return addDays(d, -((d.getDay() + 6) % 7));
};

function ridesByDay(rides: readonly PlanRide[]): Map<string, PlanRide[]> {
  const byDay = new Map<string, PlanRide[]>();
  for (const r of [...rides].sort((a, b) => a.startedAt - b.startedAt)) {
    const day = localDay(r.startedAt);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  return byDay;
}

/** How each Planned Workout stands against the Rides, in date order. */
export function linkPlans(
  plans: readonly PlannedWorkout[],
  rides: readonly PlanRide[],
  today: string = localDay(Date.now()),
): PlanLink[] {
  const byDay = ridesByDay(rides);
  const loads = dailyLoads(rides);
  return [...plans]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((plan) => {
      const dayRides = byDay.get(plan.date) ?? [];
      if (dayRides.length === 0)
        return {
          plan,
          status: plan.date < today ? "not ridden" : "planned",
          rides: dayRides,
          percent: null,
        };
      const planned = plan.load;
      return {
        plan,
        status: "achieved",
        rides: dayRides,
        percent:
          planned === null || planned <= 0
            ? null
            : ((loads.get(plan.date) ?? 0) / planned) * 100,
      };
    });
}

export interface WeekProjection {
  /** Local date of the Monday, YYYY-MM-DD. */
  readonly weekStart: string;
  /** Sum of the Planned Workouts' estimated Load in the week (unknown counts as zero). */
  readonly plannedLoad: number;
  /** Sum of the Load of the Rides in the week. */
  readonly riddenLoad: number;
  /** Fitness, Fatigue and Form at the end of the week, assuming the plan is achieved; null before any Load. */
  readonly projected: {
    readonly fitness: number;
    readonly fatigue: number;
    readonly form: number;
  } | null;
}

/**
 * Weeks (Monday start, newest first) from the earliest to the latest Ride or
 * Planned Workout. A day with a Ride uses its actual Load, a future day (today
 * or later) with a plan uses the planned Load, any other day is rest.
 */
export function projectWeeks(
  plans: readonly PlannedWorkout[],
  rides: readonly PlanRide[],
  today: string = localDay(Date.now()),
  start?: FitnessInput["start"],
): WeekProjection[] {
  const ridden = dailyLoads(rides);
  const rideDays = ridesByDay(rides);
  const planLoads = new Map(plans.map((p) => [p.date, p.load ?? 0]));
  const dates = [...rideDays.keys(), ...planLoads.keys()].sort();
  if (dates.length === 0) return [];

  const loads = new Map<string, number>(ridden);
  for (const [date, load] of planLoads)
    if (date >= today && !rideDays.has(date)) loads.set(date, load);

  const oldest = mondayOfDate(dates[0] ?? today);
  const newest = mondayOfDate(dates[dates.length - 1] ?? today);
  const finalDay = dateKey(addDays(newest, 6));
  const series = new Map(
    fitnessSeries({ loads, finalDay, start }).map((d) => [d.date, d]),
  );

  const weeks: WeekProjection[] = [];
  for (let monday = newest; monday >= oldest; monday = addDays(monday, -7)) {
    let plannedLoad = 0;
    let riddenLoad = 0;
    for (let i = 0; i < 7; i++) {
      const date = dateKey(addDays(monday, i));
      plannedLoad += planLoads.get(date) ?? 0;
      riddenLoad += ridden.get(date) ?? 0;
    }
    const end = series.get(dateKey(addDays(monday, 6)));
    weeks.push({
      weekStart: dateKey(monday),
      plannedLoad,
      riddenLoad,
      projected: end
        ? {
            fitness: end.fitness,
            fatigue: end.fatigue,
            form: end.form,
          }
        : null,
    });
  }
  return weeks;
}
