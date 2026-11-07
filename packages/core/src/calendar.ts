/**
 * Calendar: the Rider's completed Rides grouped into weeks (Monday start) and
 * days, newest first, with totals for each week. Days are in the local time zone.
 */
import type { RideSummary } from "./analysis.js";

export interface CalendarDay {
  /** Local date as YYYY-MM-DD. */
  readonly date: string;
  /** Rides of the day, earliest first. */
  readonly rides: readonly RideSummary[];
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
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function mondayOf(ms: number): Date {
  const d = new Date(ms);
  return addDays(d, -((d.getDay() + 6) % 7));
}

/**
 * Weeks from the one holding the newest Ride back to the one holding the oldest,
 * newest first. Weeks with no Rides in between are kept, empty.
 */
export function buildCalendar(rides: readonly RideSummary[]): CalendarWeek[] {
  if (rides.length === 0) return [];
  const byDay = new Map<string, RideSummary[]>();
  for (const r of [...rides].sort((a, b) => a.startedAt - b.startedAt)) {
    const key = dateKey(new Date(r.startedAt));
    byDay.set(key, [...(byDay.get(key) ?? []), r]);
  }
  const times = rides.map((r) => r.startedAt);
  const oldest = mondayOf(Math.min(...times));
  const weeks: CalendarWeek[] = [];
  for (let monday = mondayOf(Math.max(...times)); monday >= oldest; monday = addDays(monday, -7)) {
    const days: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const date = dateKey(addDays(monday, i));
      days.push({ date, rides: byDay.get(date) ?? [] });
    }
    const weekRides = days.flatMap((d) => d.rides);
    weeks.push({
      weekStart: dateKey(monday),
      days,
      rideCount: weekRides.length,
      durationSeconds: weekRides.reduce((n, r) => n + r.durationSeconds, 0),
      distanceMeters: weekRides.reduce((n, r) => n + (r.distanceMeters ?? 0), 0),
      load: weekRides.reduce((n, r) => n + (r.load ?? 0), 0),
    });
  }
  return weeks;
}
