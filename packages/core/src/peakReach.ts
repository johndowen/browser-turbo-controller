import { FITNESS_DAYS } from "./fitness.js";
import type { PlannedWorkout } from "./plannedWorkouts.js";
import type { SeasonPlan } from "./seasonPlan.js";

export interface PeakReach {
  readonly name: string;
  readonly date: string;
  readonly target: number;
  readonly fitness: number;
  readonly safe: number;
}

const parse = (k: string) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const MS_PER_DAY = 86400000;
const SAFE_FITNESS_PER_WEEK = 5;
const RECOVERY_WEEK_CYCLE = 4;

const isRecoveryWeek = (dayIndex: number) =>
  Math.floor(dayIndex / 7) % RECOVERY_WEEK_CYCLE === RECOVERY_WEEK_CYCLE - 1;

export function safePeakFitness(
  from: { date: string; fitness: number },
  date: string,
): number {
  const days = Math.round(
    (parse(date).getTime() - parse(from.date).getTime()) / MS_PER_DAY,
  );
  let fitness = from.fitness;
  for (let i = 0; i < days; i++)
    if (!isRecoveryWeek(i)) fitness += SAFE_FITNESS_PER_WEEK / 7;
  return fitness;
}

export function peakReach(input: {
  readonly from: { date: string; fitness: number; fatigue: number };
  readonly plan: SeasonPlan | null;
  readonly planned: readonly PlannedWorkout[];
}): PeakReach | null {
  const { from, plan, planned } = input;
  if (!plan) return null;
  let next: { name: string; date: string; target: number } | null = null;
  for (const g of plan.goals) {
    if (g.kind !== "peak" || g.targetFitness === undefined) continue;
    if (g.date <= from.date) continue;
    if (!next || g.date < next.date)
      next = { name: g.name, date: g.date, target: g.targetFitness };
  }
  if (!next) return null;
  const decay = Math.exp(-1 / FITNESS_DAYS);
  const loads = new Map<string, number>();
  for (const p of planned)
    loads.set(p.date, (loads.get(p.date) ?? 0) + (p.load ?? 0));
  let fitness = from.fitness;
  const day = parse(from.date);
  for (;;) {
    day.setDate(day.getDate() + 1);
    const k = key(day);
    if (k > next.date) break;
    fitness = fitness * decay + (loads.get(k) ?? 0) * (1 - decay);
  }
  return { ...next, fitness, safe: safePeakFitness(from, next.date) };
}
