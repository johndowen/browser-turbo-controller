// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import type { RideSummary } from "./analysis.js";
import type { StartingForm } from "./library.js";
import type { OutdoorLoad } from "./outdoorLoad.js";

export const FITNESS_DAYS = 42;
export const FATIGUE_DAYS = 7;

export interface FitnessDay {
  readonly date: string;
  readonly load: number;
  readonly fitness: number;
  readonly fatigue: number;
  readonly form: number;
}

export interface FitnessInput {
  readonly loads:
    | ReadonlyMap<string, number>
    | Readonly<Record<string, number>>;
  readonly start?:
    | {
        readonly date: string;
        readonly fitness: number;
        readonly fatigue: number;
      }
    | undefined;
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

export const localDay = (ms: number): string => dateKey(new Date(ms));

export interface OutdoorRideLoad {
  readonly startedAt: number;
  readonly load: OutdoorLoad;
}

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

export function fitnessStart(form: StartingForm | null): FitnessInput["start"] {
  return form
    ? { date: form.asOf, fitness: form.fitness, fatigue: form.fatigue }
    : undefined;
}

export function fitnessSeries(input: FitnessInput): FitnessDay[] {
  const loads =
    input.loads instanceof Map
      ? input.loads
      : new Map(Object.entries(input.loads));
  let firstLoad: string | undefined;
  for (const [day, load] of loads)
    if (load !== 0 && (firstLoad === undefined || day < firstLoad))
      firstLoad = day;
  const given =
    input.start && input.start.date <= input.finalDay ? input.start : undefined;
  const first =
    given && (firstLoad === undefined || given.date <= firstLoad)
      ? given.date
      : firstLoad;
  if (first === undefined || first > input.finalDay) return [];

  const keepFitness = Math.exp(-1 / FITNESS_DAYS);
  const keepFatigue = Math.exp(-1 / FATIGUE_DAYS);
  let fitness = 0;
  let fatigue = 0;
  if (given && given.date <= first) {
    fitness = given.fitness;
    fatigue = given.fatigue;
  } else if (given) {
    let gainFitness = 0;
    let gainFatigue = 0;
    let days = 0;
    const until = parseDate(given.date);
    for (let day = parseDate(first); day < until; day = addDays(day, 1)) {
      const load = loads.get(dateKey(day)) ?? 0;
      gainFitness = gainFitness * keepFitness + load * (1 - keepFitness);
      gainFatigue = gainFatigue * keepFatigue + load * (1 - keepFatigue);
      days += 1;
    }
    fitness = Math.max(0, (given.fitness - gainFitness) / keepFitness ** days);
    fatigue = Math.max(0, (given.fatigue - gainFatigue) / keepFatigue ** days);
  }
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

export interface FormZone {
  readonly name: "Very fresh" | "Fresh" | "Grey zone" | "Optimal" | "High risk";
  readonly from: number;
  readonly to: number;
}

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

export type FitnessRange =
  | "6 weeks"
  | "6 months"
  | "1 year"
  | "all"
  | "next month";
export const FITNESS_RANGES: readonly FitnessRange[] = [
  "6 weeks",
  "6 months",
  "1 year",
  "all",
  "next month",
];

export const MIN_FITNESS_DAYS = 7;

export function fitnessWindow(
  series: readonly FitnessDay[],
  range: FitnessRange,
): FitnessDay[] {
  const last = series[series.length - 1];
  if (!last || range === "all" || range === "next month") return [...series];
  const from = dateKey(firstDayOfRange(parseDate(last.date), range));
  return series.filter((d) => d.date >= from);
}

function firstDayOfRange(
  end: Date,
  range: Exclude<FitnessRange, "all" | "next month">,
): Date {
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

export interface DayReadout extends FitnessDay {
  readonly zone: FormZone["name"];
}

export function dayReadout(
  days: readonly FitnessDay[],
  index: number,
): DayReadout | undefined {
  if (days.length === 0) return undefined;
  const day = days[Math.min(days.length - 1, Math.max(0, Math.round(index)))]!;
  return { ...day, zone: formZone(day.form).name };
}

export function stepDay(
  count: number,
  index: number | null,
  delta: number,
): number {
  if (count === 0) return 0;
  const from = index ?? (delta < 0 ? count : -1);
  return Math.min(count - 1, Math.max(0, from + delta));
}

const FORECAST_CONTEXT_DAYS = 14;

export function forecastWindow(
  series: readonly FitnessDay[],
  forecast: readonly FitnessDay[],
): { days: FitnessDay[]; today: string } | null {
  const last = series[series.length - 1];
  if (!last) return null;
  const from = dateKey(addDays(parseDate(last.date), -FORECAST_CONTEXT_DAYS));
  const ridden = series.filter((d) => d.date >= from);
  const ahead = forecast.filter((d) => d.date > last.date);
  return { days: [...ridden, ...ahead], today: last.date };
}
