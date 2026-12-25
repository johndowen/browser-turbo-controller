import {
  type BandLimit,
  bandLimits,
  dailyLoads,
  fitnessSeries,
  fitnessStart,
  generateWeekWorkouts,
  type Library,
  listRides,
  localDay,
  type RideFileStore,
  rebuildOutline,
  type StoredWorkout,
  storedEfforts,
} from "@turbo/core";
import {
  type AccountPlan,
  accountPlanLibrary,
  type PlanChange,
} from "./accountPlans.js";
import { riderSettings } from "./accountSettings.js";
import { NEEDS_CONNECTION } from "./accountWorkouts.js";
import {
  type GeneratedPlan,
  readGoal,
  type SavedGoal,
  testMinutesOf,
  writeGoal,
} from "./ftpGoal.js";

const LEAD_DAYS = 7;

export interface PlanAccount {
  readonly plans: readonly AccountPlan[];
  readonly save: (change: PlanChange) => Promise<void>;
  readonly saveWorkout?: (workout: StoredWorkout) => Promise<void>;
}

let notice: string | null = null;
const listeners = new Set<() => void>();
const setNotice = (next: string | null) => {
  if (next === notice) return;
  notice = next;
  for (const l of listeners) l();
};
export const generationNotice = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get: () => notice,
};

const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + n).getTime());
};

async function replan(
  library: Library,
  plansLibrary: Library,
  rideFiles: RideFileStore,
  today: string,
): Promise<SavedGoal | null> {
  const goal = readGoal();
  if (!goal) return null;
  const ended = goal.outline.filter((w) => addDays(w.start, 6) < today);
  const last = ended.at(-1);
  if (!last || last.week <= (goal.rebuiltThrough ?? 0)) return goal;
  let rides: Awaited<ReturnType<typeof listRides>>;
  try {
    rides = await listRides(rideFiles);
  } catch {
    return goal;
  }
  const end = addDays(last.start, 6);
  const actual = rides
    .filter((r) => {
      const d = localDay(r.startedAt);
      return d >= last.start && d <= end;
    })
    .reduce((t, r) => t + (r.load ?? 0), 0);
  const series = fitnessSeries({
    loads: dailyLoads(rides),
    start: fitnessStart(riderSettings(library, {}).startingForm),
    finalDay: addDays(today, -1),
  });
  const now = series.at(-1);
  const fitness = now ? now.fitness : 0;
  const form = now ? fitness - now.fatigue : 0;
  const started = goal.outline.filter((w) => w.start < today).at(-1);
  const rebuilt = rebuildOutline({
    outline: goal.outline,
    endedWeek: last.week,
    actualLoad: actual,
    fitness,
    form,
    keepThrough: started?.week ?? last.week,
  });
  const changed = (goal.generatedWeeks ?? []).filter(
    (n) =>
      rebuilt.outline.find((w) => w.week === n)?.targetLoad !==
      goal.outline.find((w) => w.week === n)?.targetLoad,
  );
  const regenerate = new Set(changed);
  const generated = goal.generated ?? [];
  for (const g of generated) {
    if (!regenerate.has(g.week) || g.date < today) continue;
    const held = plansLibrary.plans.find((p) => p.date === g.date);
    if (held && held.name === g.name && held.text === g.text)
      await plansLibrary.removePlan(g.date);
  }
  const next: SavedGoal = {
    ...goal,
    outline: rebuilt.outline,
    rebuiltThrough: last.week,
    generatedWeeks: (goal.generatedWeeks ?? []).filter(
      (n) => !regenerate.has(n),
    ),
    generated: generated.filter((g) => !regenerate.has(g.week)),
  };
  writeGoal(next);
  return next;
}

export async function generateDueWeeks(input: {
  library: Library;
  rideFiles: RideFileStore;
  today: string;
  account?: PlanAccount | undefined;
}): Promise<boolean> {
  const { library, rideFiles, today, account } = input;
  const plansLibrary = account
    ? accountPlanLibrary(library, account.plans, account.save)
    : library;
  const ftp = riderSettings(library, {}).ftp;
  const before = readGoal();
  if (before === null || ftp === null) return false;
  const goal = await replan(library, plansLibrary, rideFiles, today);
  if (!goal) return false;
  const replanned = goal.rebuiltThrough !== before.rebuiltThrough;
  const done = new Set(goal.generatedWeeks ?? []);
  const due = goal.outline.filter(
    (w) =>
      !done.has(w.week) &&
      w.start <= addDays(today, LEAD_DAYS) &&
      addDays(w.start, 6) >= today,
  );
  if (due.length === 0) return replanned;
  let limits: BandLimit[] = [];
  try {
    const rides = await listRides(rideFiles);
    limits = bandLimits(await storedEfforts(rideFiles, rides, ftp), today);
  } catch {
    limits = [];
  }
  const generated: GeneratedPlan[] = [...(goal.generated ?? [])];
  let refused: string | null = null;
  for (const week of due) {
    let weekRefused = false;
    const made = generateWeekWorkouts({
      week,
      ftp,
      limits,
      testMinutes: testMinutesOf(goal),
    });
    for (const w of made) {
      if (w.date < today) continue;
      if (plansLibrary.plans.some((p) => p.date === w.date)) continue;
      if (!account) {
        const saved = await library.create(w.name, w.text);
        if (!saved.ok) continue;
      }
      if (account?.saveWorkout) {
        try {
          await account.saveWorkout({
            id: `goal-${w.date}`,
            name: w.name.trim(),
            text: w.text,
          });
        } catch (e) {
          weekRefused = true;
          refused = e instanceof Error ? e.message : NEEDS_CONNECTION;
          continue;
        }
      }
      const result = await plansLibrary.planWorkout(w.date, w.name, w.text);
      if (account && !result.ok) {
        weekRefused = true;
        refused = result.message;
        continue;
      }
      generated.push({
        week: week.week,
        date: w.date,
        name: w.name.trim(),
        text: w.text,
      });
    }
    if (!weekRefused) done.add(week.week);
  }
  if (account) setNotice(refused);
  writeGoal({ ...goal, generatedWeeks: [...done], generated });
  return true;
}
