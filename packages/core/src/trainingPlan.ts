import { fitnessSeries } from "./fitness.js";
import type { BaselineWeek, TrainingBaseline } from "./trainingBaseline.js";

export const MIN_GOAL_WEEKS = 4;
export const MAX_GOAL_WEEKS = 16;
const BUILD_STEP = 1.06;
const RECOVERY_RATIO = 0.6;
const FITNESS_RISE_CAP = 5;
const Z4_STEP = 0.02;

export type PlanEmphasis = "build" | "recovery" | "recovery with retest";

export interface PlanWeek {
  readonly week: number;
  readonly start: string;
  readonly targetLoad: number;
  readonly emphasis: PlanEmphasis;
  readonly retest: boolean;
  readonly z4plusShare: number;
}

export interface FtpGoal {
  readonly targetFtp: number;
  readonly weeks: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const key = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k: string) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (k: string, n: number) => {
  const d = parse(k);
  return key(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

const completeWeeks = (weeks: readonly BaselineWeek[]) =>
  weeks.slice(0, -1).slice(-4);

export function planBaselineLoad(baseline: TrainingBaseline): number {
  const w = completeWeeks(baseline.weeks);
  return w.length === 0 ? 0 : w.reduce((t, x) => t + x.load, 0) / w.length;
}

export function planZ4Share(baseline: TrainingBaseline): number {
  let z4 = 0;
  let all = 0;
  for (const w of completeWeeks(baseline.weeks)) {
    z4 += w.bands?.z4plus ?? 0;
    all += (w.zones ?? []).reduce((a, b) => a + b, 0);
  }
  return all === 0 ? 0 : z4 / all;
}

export function nextMonday(today: string): string {
  const dow = parse(today).getDay();
  return addDays(today, (8 - dow) % 7 || 7);
}

export type GoalCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export function checkFtpGoal(input: {
  currentFtp: number | null;
  targetFtp: number;
  weeks: number;
  baselineLoad: number;
}): GoalCheck {
  const { currentFtp, targetFtp, weeks, baselineLoad } = input;
  if (currentFtp === null || currentFtp <= 0)
    return { ok: false, message: "Set your FTP first." };
  if (
    !Number.isInteger(weeks) ||
    weeks < MIN_GOAL_WEEKS ||
    weeks > MAX_GOAL_WEEKS
  )
    return {
      ok: false,
      message: `The goal length must be ${MIN_GOAL_WEEKS} to ${MAX_GOAL_WEEKS} weeks.`,
    };
  if (!(targetFtp > currentFtp))
    return {
      ok: false,
      message: "The target must be above the current FTP.",
    };
  if (!(baselineLoad > 0))
    return {
      ok: false,
      message: "A plan needs some recent riding to build on.",
    };
  return { ok: true };
}

export function buildOutline(input: {
  baselineLoad: number;
  fitness: number;
  z4Share: number;
  weeks: number;
  today: string;
}): PlanWeek[] {
  const { baselineLoad, fitness, z4Share, weeks, today } = input;
  const first = nextMonday(today);
  const days: Record<string, number> = {};
  const endFitness = (
    from: string,
    upto: string,
    extra: Record<string, number>,
  ) => {
    const s = fitnessSeries({
      loads: { ...days, ...extra },
      start: { date: from, fitness, fatigue: fitness },
      finalDay: upto,
    });
    const f = s.at(-1)?.fitness ?? fitness;
    return f;
  };
  const out: PlanWeek[] = [];
  let lastBuildLoad = baselineLoad;
  let lastBuildShare = z4Share;
  let prevLoad = baselineLoad;
  const froms = [today, first];
  let prevEnds = [fitness, fitness];
  for (let i = 1; i <= weeks; i++) {
    const start = addDays(first, (i - 1) * 7);
    const end = addDays(start, 6);
    const recovery = i % 4 === 0 || i === weeks;
    let load: number;
    let share: number;
    if (recovery) {
      load = prevLoad * RECOVERY_RATIO;
      share = Math.max(0, lastBuildShare - Z4_STEP);
    } else {
      load = lastBuildLoad * BUILD_STEP;
      share = Math.min(1, lastBuildShare + Z4_STEP);
      const endWith = (l: number) => {
        const extra: Record<string, number> = {};
        for (let d = 0; d < 7; d++) extra[addDays(start, d)] = l / 7;
        return froms.map((f) => endFitness(f, end, extra));
      };
      const breaks = (l: number) =>
        endWith(l).some((e, k) => e - (prevEnds[k] ?? 0) > FITNESS_RISE_CAP);
      if (breaks(load)) {
        let lo = 0;
        let hi = load;
        for (let n = 0; n < 40; n++) {
          const mid = (lo + hi) / 2;
          if (breaks(mid)) hi = mid;
          else lo = mid;
        }
        load = lo;
      }
      lastBuildLoad = load;
      lastBuildShare = share;
    }
    for (let d = 0; d < 7; d++) days[addDays(start, d)] = load / 7;
    prevEnds = froms.map((f) => endFitness(f, end, {}));
    prevLoad = load;
    out.push({
      week: i,
      start,
      targetLoad: load,
      emphasis: recovery ? "recovery with retest" : "build",
      retest: recovery,
      z4plusShare: share,
    });
  }
  return out;
}
