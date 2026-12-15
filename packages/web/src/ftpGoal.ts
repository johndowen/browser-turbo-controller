import {
  buildOutline,
  checkFtpGoal,
  DEFAULT_FTP_TEST_MINUTES,
  FTP_TEST_WARMUP_SECONDS,
  type FtpGoal,
  type FtpTestMinutes,
  ftpTestWorkoutText,
  isFtpTestMinutes,
  type PlanWeek,
  planBaselineLoad,
  planZ4Share,
  proposeFtpFromTest,
  type TrainingBaseline,
} from "@turbo/core";
import { riderKey } from "./riderSettingsKey.js";

const KEY = "turbo.ftpGoal";

export interface SavedGoal extends FtpGoal {
  readonly outline: readonly PlanWeek[];
  readonly testMinutes?: FtpTestMinutes;
  readonly generatedWeeks?: readonly number[];
  readonly rebuiltThrough?: number;
  readonly generated?: readonly GeneratedPlan[];
  readonly answeredTests?: readonly string[];
}

export interface GeneratedPlan {
  readonly week: number;
  readonly date: string;
  readonly name: string;
  readonly text: string;
}

export interface TestWorkout {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly minutes: FtpTestMinutes;
}

const lastDay = (start: string) => {
  const [y = 0, m = 1, d = 1] = start.split("-").map(Number);
  const e = new Date(y, m - 1, d + 6);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${e.getFullYear()}-${p(e.getMonth() + 1)}-${p(e.getDate())}`;
};

export const testMinutesOf = (goal: SavedGoal): FtpTestMinutes =>
  isFtpTestMinutes(goal.testMinutes)
    ? goal.testMinutes
    : DEFAULT_FTP_TEST_MINUTES;

export function testWorkouts(goal: SavedGoal): TestWorkout[] {
  const minutes = testMinutesOf(goal);
  return goal.outline
    .filter((w) => w.retest)
    .map((w) => ({
      date: lastDay(w.start),
      name: `${minutes}-Minute FTP Test`,
      text: ftpTestWorkoutText(minutes),
      minutes,
    }));
}

export function setTestMinutes(minutes: FtpTestMinutes): SavedGoal | null {
  const goal = readGoal();
  if (!goal) return null;
  const next = { ...goal, testMinutes: minutes };
  writeGoal(next);
  return next;
}

export function proposeFtpForRide(
  goal: SavedGoal | null,
  rideDate: string,
  watts: readonly number[],
): number | null {
  if (!goal) return null;
  const test = testWorkouts(goal).find((t) => t.date === rideDate);
  if (!test) return null;
  return proposeFtpFromTest(test.minutes, watts.slice(FTP_TEST_WARMUP_SECONDS));
}

function isSavedGoal(g: unknown): g is SavedGoal {
  return (
    typeof g === "object" &&
    g !== null &&
    "outline" in g &&
    Array.isArray(g.outline)
  );
}

export function readGoal(): SavedGoal | null {
  try {
    const raw = localStorage.getItem(riderKey(KEY));
    if (!raw) return null;
    const g: unknown = JSON.parse(raw);
    return isSavedGoal(g) ? g : null;
  } catch {
    return null;
  }
}

export function writeGoal(goal: SavedGoal | null): void {
  try {
    if (goal) localStorage.setItem(riderKey(KEY), JSON.stringify(goal));
    else localStorage.removeItem(riderKey(KEY));
  } catch {
    return;
  }
}

export type GoalResult =
  | { readonly ok: true; readonly goal: SavedGoal }
  | { readonly ok: false; readonly message: string };

export function setFtpGoal(input: {
  ftp: number | null;
  targetFtp: number;
  weeks: number;
  baseline: TrainingBaseline | null;
  fitness: number;
  today: string;
}): GoalResult {
  const baselineLoad = input.baseline ? planBaselineLoad(input.baseline) : 0;
  const check = checkFtpGoal({
    currentFtp: input.ftp,
    targetFtp: input.targetFtp,
    weeks: input.weeks,
    baselineLoad,
  });
  if (!check.ok) return check;
  const goal: SavedGoal = {
    targetFtp: input.targetFtp,
    weeks: input.weeks,
    outline: buildOutline({
      baselineLoad,
      fitness: input.fitness,
      z4Share: input.baseline ? planZ4Share(input.baseline) : 0,
      weeks: input.weeks,
      today: input.today,
    }),
  };
  writeGoal(goal);
  return { ok: true, goal };
}

export interface TestOffer {
  readonly date: string;
  readonly ftp: number;
}

export function pendingTestOffer(
  goal: SavedGoal | null,
  rides: readonly { startedAt: number }[],
  today: string,
  wattsOf: (startedAt: number) => readonly number[],
  dayOf: (ms: number) => string,
): TestOffer | null {
  if (!goal) return null;
  const dates = testWorkouts(goal).map((t) => t.date);
  const latest = rides
    .filter((r) => {
      const d = dayOf(r.startedAt);
      return dates.includes(d) && d <= today;
    })
    .sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!latest) return null;
  const date = dayOf(latest.startedAt);
  if (goal.answeredTests?.includes(date)) return null;
  const ftp = proposeFtpForRide(goal, date, wattsOf(latest.startedAt));
  return ftp === null ? null : { date, ftp };
}

export function answerTest(date: string): void {
  const goal = readGoal();
  if (!goal) return;
  writeGoal({
    ...goal,
    answeredTests: [...(goal.answeredTests ?? []), date],
  });
}
