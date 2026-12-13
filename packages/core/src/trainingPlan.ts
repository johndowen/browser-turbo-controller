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
  readonly note?: string;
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
    return s.at(-1)?.fitness ?? fitness;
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

const HIGH_RISK_FORM = -30;

export interface RebuiltOutline {
  readonly outline: PlanWeek[];
  readonly note: string | null;
}

export function rebuildOutline(input: {
  outline: readonly PlanWeek[];
  endedWeek: number;
  actualLoad: number;
  fitness: number;
  form: number;
  keepThrough?: number;
}): RebuiltOutline {
  const { outline, endedWeek, actualLoad, fitness, form } = input;
  const keep = Math.max(endedWeek, input.keepThrough ?? endedWeek);
  const ended = outline.find((w) => w.week === endedWeek);
  const next = outline.find((w) => w.week === endedWeek + 1);
  if (!ended || !next) return { outline: [...outline], note: null };
  const total = outline.length;
  let state = { fitness, fatigue: fitness - form };
  const cap = (start: string, load: number) => {
    const run = (l: number) => {
      const loads: Record<string, number> = {};
      for (let d = 0; d < 7; d++) loads[addDays(start, d)] = l / 7;
      const s = fitnessSeries({
        loads,
        start: { date: start, ...state },
        finalDay: addDays(start, 6),
      });
      return s.at(-1);
    };
    const rises = (l: number) =>
      (run(l)?.fitness ?? state.fitness) - state.fitness > FITNESS_RISE_CAP;
    let out = load;
    if (rises(load)) {
      let lo = 0;
      let hi = load;
      for (let n = 0; n < 40; n++) {
        const mid = (lo + hi) / 2;
        if (rises(mid)) hi = mid;
        else lo = mid;
      }
      out = lo;
    }
    const end = run(out);
    if (end) state = { fitness: end.fitness, fatigue: end.fatigue };
    return out;
  };
  const kept = outline.filter((w) => w.week <= keep);
  const out: PlanWeek[] = [...kept];
  let lastBuild =
    ended.emphasis === "build"
      ? actualLoad
      : ([...outline]
          .reverse()
          .find((w) => w.week < endedWeek && w.emphasis === "build")
          ?.targetLoad ?? actualLoad);
  let prev = actualLoad;
  let note: string | null = null;
  for (const w of outline.filter((x) => x.week > endedWeek)) {
    const first = w.week === endedWeek + 1;
    let item: PlanWeek;
    if (first) {
      const planned = Math.round(ended.targetLoad);
      const done = Math.round(actualLoad);
      const verdict =
        done < planned
          ? "under plan"
          : done > planned
            ? "over plan"
            : "on plan";
      const head = `Week ${endedWeek} came in ${verdict} (${done} of ${planned})`;
      const risk = form < HIGH_RISK_FORM;
      const wasRecovery = next.emphasis !== "build";
      if (wasRecovery || risk) {
        note = risk
          ? `${head} and Form is in High risk, so week ${w.week} is a recovery week.`
          : `${head}, so week ${w.week} stays a recovery week.`;
        item = {
          ...w,
          emphasis: wasRecovery ? w.emphasis : "recovery",
          retest: wasRecovery ? w.retest : false,
          targetLoad: actualLoad * RECOVERY_RATIO,
        };
        cap(w.start, item.targetLoad);
      } else {
        note = `${head}, so week ${w.week} builds from it.`;
        item = { ...w, targetLoad: cap(w.start, actualLoad * BUILD_STEP) };
        lastBuild = item.targetLoad;
      }
      item = { ...item, note };
      prev = item.targetLoad;
    } else if (w.emphasis !== "build" || w.week === total) {
      item = { ...w, targetLoad: prev * RECOVERY_RATIO };
      cap(w.start, item.targetLoad);
      prev = item.targetLoad;
    } else {
      item = { ...w, targetLoad: cap(w.start, lastBuild * BUILD_STEP) };
      lastBuild = item.targetLoad;
      prev = item.targetLoad;
    }
    if (w.week > keep) out.push(item);
  }
  return { outline: out, note };
}
