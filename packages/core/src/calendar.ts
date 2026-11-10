// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * Calendar: the Rider's completed Rides grouped into weeks (Monday start) and
 * days, newest first, with totals for each week. Days are in the local time zone.
 */
import type { RideSummary } from "./analysis.js";
import {
  dailyLoads,
  type FitnessInput,
  fitnessSeries,
  localDay,
} from "./fitness.js";

export interface CalendarDay {
  /** Local date as YYYY-MM-DD. */
  readonly date: string;
  /** Rides of the day, earliest first. */
  readonly rides: readonly RideSummary[];
}

/** End-of-week Fitness, Fatigue and Form, and the week's Ramp. */
export interface WeekFitness {
  readonly fitness: number;
  readonly fatigue: number;
  readonly form: number;
  /** Fitness at the end of the week minus Fitness at the end of the week before (zero before the first Ride). */
  readonly ramp: number;
}

export interface CalendarWeek {
  /** Local date of the Monday, YYYY-MM-DD. */
  readonly weekStart: string;
  /** All seven days, Monday first, including days without Rides. */
  readonly days: readonly CalendarDay[];
  readonly rideCount: number;
  readonly durationSeconds: number;
  /** Metres; Rides without distance add nothing. */
  readonly distanceMeters: number;
  readonly load: number;
  /** Null for a week that has not started or that ends before the first Ride's day. For the current week the values are as of today. */
  readonly fitness: WeekFitness | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The earlier of two YYYY-MM-DD dates. */
const earlier = (a: string, b: string) => (a < b ? a : b);

function mondayOf(ms: number): Date {
  const d = new Date(ms);
  return addDays(d, -((d.getDay() + 6) % 7));
}

/**
 * Weeks from the one holding the newest Ride back to the one holding the oldest,
 * newest first. Weeks with no Rides in between are kept, empty. Fitness starts from `start` when given.
 */
export function buildCalendar(
  rides: readonly RideSummary[],
  today: string = localDay(Date.now()),
  start?: FitnessInput["start"],
  /** Extra dates (YYYY-MM-DD, e.g. Planned Workouts) whose weeks must be shown even without Rides. */
  extraDays: readonly string[] = [],
): CalendarWeek[] {
  if (rides.length === 0) return [];
  const byDay = new Map<string, RideSummary[]>();
  for (const r of [...rides].sort((a, b) => a.startedAt - b.startedAt)) {
    const key = dateKey(new Date(r.startedAt));
    byDay.set(key, [...(byDay.get(key) ?? []), r]);
  }
  const times = rides.map((r) => r.startedAt);
  const earliestExtra = extraDays.reduce<string | null>(
    (a, d) => (a === null || d < a ? d : a),
    null,
  );
  const oldestRide = mondayOf(Math.min(...times));
  const oldest =
    earliestExtra !== null && earliestExtra < dateKey(oldestRide)
      ? mondayOf(new Date(`${earliestExtra}T12:00:00`).getTime())
      : oldestRide;
  const newest = mondayOf(Math.max(...times));
  const finalDay = earlier(dateKey(addDays(newest, 6)), today);
  const series = new Map(
    fitnessSeries({ loads: dailyLoads(rides), finalDay, start }).map((d) => [
      d.date,
      d,
    ]),
  );
  const weeks: CalendarWeek[] = [];
  for (let monday = newest; monday >= oldest; monday = addDays(monday, -7)) {
    const days: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const date = dateKey(addDays(monday, i));
      days.push({ date, rides: byDay.get(date) ?? [] });
    }
    const end = series.get(earlier(days[6]!.date, today));
    const dayBefore = dateKey(addDays(monday, -1));
    const startsLater =
      start !== undefined && start.date <= finalDay && start.date > dayBefore;
    const before =
      series.get(dayBefore)?.fitness ?? (startsLater ? start.fitness : 0);
    const weekRides = days.flatMap((d) => d.rides);
    weeks.push({
      weekStart: dateKey(monday),
      days,
      rideCount: weekRides.length,
      durationSeconds: weekRides.reduce((n, r) => n + r.durationSeconds, 0),
      distanceMeters: weekRides.reduce(
        (n, r) => n + (r.distanceMeters ?? 0),
        0,
      ),
      load: weekRides.reduce((n, r) => n + (r.load ?? 0), 0),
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
  return weeks;
}
