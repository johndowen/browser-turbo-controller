// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
/**
 * Fitness, Fatigue and Form from the Rider's daily Load. Days are local calendar
 * days (YYYY-MM-DD); values are end-of-day. Fitness and Fatigue are exponentially
 * weighted averages of daily Load with fixed time constants of 42 and 7 days.
 */
import type { RideSummary } from "./analysis.js";
import type { StartingForm } from "./library.js";
import type { OutdoorLoad } from "./outdoorLoad.js";

export const FITNESS_DAYS = 42;
export const FATIGUE_DAYS = 7;

export interface FitnessDay {
  /** Local date as YYYY-MM-DD. */
  readonly date: string;
  readonly load: number;
  /** End of day. */
  readonly fitness: number;
  /** End of day. */
  readonly fatigue: number;
  /** The previous day's Fitness minus the previous day's Fatigue. */
  readonly form: number;
}

export interface FitnessInput {
  /** Load of each local day; days not listed count as zero. */
  readonly loads:
    | ReadonlyMap<string, number>
    | Readonly<Record<string, number>>;
  /**
   * Fitness and Fatigue at the end of the day before `date`, where the series begins.
   * Rides before `date` are ignored. Without it, or when `date` is after `finalDay`, the series
   * begins on the first day with Load and both start at zero.
   */
  readonly start?:
    | {
        readonly date: string;
        readonly fitness: number;
        readonly fatigue: number;
      }
    | undefined;
  /** Last day of the series, inclusive. */
  readonly finalDay: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Local calendar day of a time, as YYYY-MM-DD. */
export const localDay = (ms: number): string => dateKey(new Date(ms));

/** An Outdoor Ride as Fitness sees it: when it started and its stored Load. */
export interface OutdoorRideLoad {
  readonly startedAt: number;
  readonly load: OutdoorLoad;
}

/** Daily Load: the sum of the Load of all Rides, Indoor and Outdoor, on each local calendar day. Rides without Load add nothing. */
export function dailyLoads(
  rides: readonly (RideSummary | OutdoorRideLoad)[],
): Map<string, number> {
  const loads = new Map<string, number>();
  for (const r of rides) {
    const day = localDay(r.startedAt);
    const load =
      typeof r.load === "object" && r.load !== null ? r.load.load : r.load;
    loads.set(day, (loads.get(day) ?? 0) + (load ?? 0));
  }
  return loads;
}

/** The series start for the Rider's starting Fitness and Fatigue; undefined when none were entered. */
export function fitnessStart(form: StartingForm | null): FitnessInput["start"] {
  return form
    ? { date: form.asOf, fitness: form.fitness, fatigue: form.fatigue }
    : undefined;
}

/** The daily series from the start (or first Load) to the final day; empty when there is nothing to show. */
export function fitnessSeries(input: FitnessInput): FitnessDay[] {
  const loads =
    input.loads instanceof Map
      ? input.loads
      : new Map(Object.entries(input.loads));
  const start =
    input.start && input.start.date <= input.finalDay ? input.start : undefined;
  let first = start?.date;
  if (first === undefined)
    for (const [day, load] of loads)
      if (load !== 0 && (first === undefined || day < first)) first = day;
  if (first === undefined || first > input.finalDay) return [];

  let fitness = start?.fitness ?? 0;
  let fatigue = start?.fatigue ?? 0;
  const keepFitness = Math.exp(-1 / FITNESS_DAYS);
  const keepFatigue = Math.exp(-1 / FATIGUE_DAYS);
  const series: FitnessDay[] = [];
  const last = parseDate(input.finalDay);
  for (let day = parseDate(first); day <= last; day = addDays(day, 1)) {
    const date = dateKey(day);
    const load = loads.get(date) ?? 0;
    const form = fitness - fatigue;
    fitness = fitness * keepFitness + load * (1 - keepFitness);
    fatigue = fatigue * keepFatigue + load * (1 - keepFatigue);
    series.push({ date, load, fitness, fatigue, form });
  }
  return series;
}

/** A band of Form with a label, from `from` (inclusive) up to `to` (exclusive). */
export interface FormZone {
  readonly name: "Very fresh" | "Fresh" | "Grey zone" | "Optimal" | "High risk";
  readonly from: number;
  readonly to: number;
}

/** Form zones, freshest first. */
export const FORM_ZONES: readonly FormZone[] = [
  { name: "Very fresh", from: 20, to: Infinity },
  { name: "Fresh", from: 5, to: 20 },
  { name: "Grey zone", from: -10, to: 5 },
  { name: "Optimal", from: -30, to: -10 },
  { name: "High risk", from: -Infinity, to: -30 },
];

export function formZone(form: number): FormZone {
  return FORM_ZONES.find((z) => form >= z.from)!;
}

export type FitnessRange = "6 weeks" | "6 months" | "1 year" | "all";
export const FITNESS_RANGES: readonly FitnessRange[] = [
  "6 weeks",
  "6 months",
  "1 year",
  "all",
];

/** Fewer days than this from the first Load is too short to show lines meaningfully. */
export const MIN_FITNESS_DAYS = 7;

/** The days of a series, ending on its last day, that fall in the range. */
export function fitnessWindow(
  series: readonly FitnessDay[],
  range: FitnessRange,
): FitnessDay[] {
  const last = series[series.length - 1];
  if (!last || range === "all") return [...series];
  const from = dateKey(firstDayOfRange(parseDate(last.date), range));
  return series.filter((d) => d.date >= from);
}

function firstDayOfRange(end: Date, range: Exclude<FitnessRange, "all">): Date {
  switch (range) {
    case "6 weeks":
      return addDays(end, -(6 * 7 - 1));
    case "6 months":
      return addDays(
        new Date(end.getFullYear(), end.getMonth() - 6, end.getDate()),
        1,
      );
    case "1 year":
      return addDays(
        new Date(end.getFullYear() - 1, end.getMonth(), end.getDate()),
        1,
      );
  }
}

/** What the chart's readout says about one day: the day's own point in the series and its Form zone. */
export interface DayReadout extends FitnessDay {
  readonly zone: FormZone["name"];
}

/** The readout for the day at `index` of the days the chart draws; the index is clamped to them. Undefined when there are none. */
export function dayReadout(
  days: readonly FitnessDay[],
  index: number,
): DayReadout | undefined {
  if (days.length === 0) return undefined;
  const day = days[Math.min(days.length - 1, Math.max(0, Math.round(index)))]!;
  return { ...day, zone: formZone(day.form).name };
}

/** The index one or more days on from `index` (negative goes back), stopping at the first and last day. */
export function stepDay(
  count: number,
  index: number | null,
  delta: number,
): number {
  if (count === 0) return 0;
  const from = index ?? (delta < 0 ? count : -1);
  return Math.min(count - 1, Math.max(0, from + delta));
}
