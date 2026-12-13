import {
  buildOutline,
  checkFtpGoal,
  type FtpGoal,
  type PlanWeek,
  planBaselineLoad,
  planZ4Share,
  type TrainingBaseline,
} from "@turbo/core";

const KEY = "turbo.ftpGoal";

export interface SavedGoal extends FtpGoal {
  readonly outline: readonly PlanWeek[];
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
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const g: unknown = JSON.parse(raw);
    return isSavedGoal(g) ? g : null;
  } catch {
    return null;
  }
}

export function writeGoal(goal: SavedGoal | null): void {
  try {
    if (goal) localStorage.setItem(KEY, JSON.stringify(goal));
    else localStorage.removeItem(KEY);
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
