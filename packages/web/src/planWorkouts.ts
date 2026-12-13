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
  storedEfforts,
} from "@turbo/core";
import { riderSettings } from "./accountSettings.js";
import {
  type GeneratedPlan,
  readGoal,
  type SavedGoal,
  testMinutesOf,
  writeGoal,
} from "./ftpGoal.js";

const LEAD_DAYS = 7;

const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + n).getTime());
};

async function replan(
  library: Library,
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
    const held = library.plans.find((p) => p.date === g.date);
    if (held && held.name === g.name && held.text === g.text)
      await library.removePlan(g.date);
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
}): Promise<boolean> {
  const { library, rideFiles, today } = input;
  const ftp = riderSettings(library, {}).ftp;
  if (readGoal() === null || ftp === null) return false;
  const before = readGoal();
  const goal = await replan(library, rideFiles, today);
  if (!goal) return false;
  const replanned =
    goal !== before && goal.rebuiltThrough !== before?.rebuiltThrough;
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
  for (const week of due) {
    const made = generateWeekWorkouts({
      week,
      ftp,
      limits,
      testMinutes: testMinutesOf(goal),
    });
    for (const w of made) {
      if (w.date < today) continue;
      if (library.plans.some((p) => p.date === w.date)) continue;
      const saved = await library.create(w.name, w.text);
      if (!saved.ok) continue;
      await library.planWorkout(w.date, w.name, w.text);
      generated.push({
        week: week.week,
        date: w.date,
        name: w.name.trim(),
        text: w.text,
      });
    }
    done.add(week.week);
  }
  writeGoal({ ...goal, generatedWeeks: [...done], generated });
  return true;
}
