import { FITNESS_DAYS } from "./fitness.js";
import { safePeakFitness } from "./peakReach.js";
import type { PlannedWorkout } from "./plannedWorkouts.js";
import { estimatePlanLoad } from "./plannedWorkouts.js";

export interface PeakRide {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number;
}

const SAFE_WEEKLY_RISE = 5;
const WEEK = 7;
const MAX_MINUTES = 600;
const LOAD_DECIMALS = 1e6;

const stamp = (d: Date) => d.toISOString().slice(0, 10);
const nextDays = (after: string, upTo: string): string[] => {
  const out: string[] = [];
  const d = new Date(`${after}T00:00:00Z`);
  for (;;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (stamp(d) > upTo) return out;
    out.push(stamp(d));
  }
};

export function peakRides(input: {
  readonly from: { date: string; fitness: number };
  readonly planned: readonly PlannedWorkout[];
  readonly peak: { date: string; target: number };
  readonly ftp: number;
}): PeakRide[] {
  const { from, planned, peak, ftp } = input;
  const busy = new Set(planned.map((p) => p.date));
  const own = new Map<string, number>();
  for (const p of planned)
    own.set(p.date, (own.get(p.date) ?? 0) + (p.load ?? 0));
  const all = nextDays(from.date, peak.date);
  const free = all.filter((d) => !busy.has(d));
  const cache = new Map<number, PeakRide>();
  const make = (minutes: number): PeakRide => {
    const hit = cache.get(minutes);
    if (hit) return hit;
    const text = `-${minutes}m 70%`;
    const load = estimatePlanLoad(text, ftp) ?? 0;
    const ride = {
      date: "",
      name: `Endurance ${minutes} min`,
      text,
      load: Math.round(load * LOAD_DECIMALS) / LOAD_DECIMALS,
    };
    cache.set(minutes, ride);
    return ride;
  };
  const decay = Math.exp(-1 / FITNESS_DAYS);
  const replay = (minutes: readonly number[]) => {
    const byDay = new Map<string, number>();
    free.forEach((d, i) => {
      byDay.set(d, make(minutes[i] ?? 0).load);
    });
    let f = from.fitness;
    const series = [f];
    for (const d of all) {
      f = f * decay + (own.get(d) ?? byDay.get(d) ?? 0) * (1 - decay);
      series.push(f);
    }
    return series;
  };
  const rises = (s: readonly number[]) =>
    s.every(
      (v, i) =>
        i + WEEK >= s.length || (s[i + WEEK] ?? 0) - v <= SAFE_WEEKLY_RISE,
    );
  const uniform = (m: number) => free.map(() => m);
  const end = (m: readonly number[]) => replay(m).at(-1) ?? from.fitness;
  const safe = safePeakFitness(from, peak.date);
  const reachable = peak.target <= safe;
  const aim = reachable ? peak.target + 1 : safe;
  let m = 0;
  while (
    m < MAX_MINUTES &&
    (reachable ? end(uniform(m)) < aim : end(uniform(m + 1)) <= aim) &&
    rises(replay(uniform(m + 1)))
  )
    m++;
  const minutes = uniform(m);
  while (reachable && minutes.length > 0 && end(minutes) > aim) {
    const last = minutes.length - 1;
    minutes[last] = (minutes[last] ?? 0) - 1;
  }
  return free.map((date, i) => ({ ...make(minutes[i] ?? 0), date }));
}
