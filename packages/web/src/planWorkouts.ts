import {
  type BandLimit,
  bandLimits,
  generateWeekWorkouts,
  type Library,
  listRides,
  localDay,
  type RideFileStore,
  storedEfforts,
} from "@turbo/core";
import { riderSettings } from "./accountSettings.js";
import { readGoal, testMinutesOf, writeGoal } from "./ftpGoal.js";

const LEAD_DAYS = 7;

const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + n).getTime());
};

export async function generateDueWeeks(input: {
  library: Library;
  rideFiles: RideFileStore;
  today: string;
}): Promise<boolean> {
  const { library, rideFiles, today } = input;
  const goal = readGoal();
  const ftp = riderSettings(library, {}).ftp;
  if (!goal || ftp === null) return false;
  const done = new Set(goal.generatedWeeks ?? []);
  const due = goal.outline.filter(
    (w) =>
      !done.has(w.week) &&
      w.start <= addDays(today, LEAD_DAYS) &&
      addDays(w.start, 6) >= today,
  );
  if (due.length === 0) return false;
  let limits: BandLimit[] = [];
  try {
    const rides = await listRides(rideFiles);
    limits = bandLimits(await storedEfforts(rideFiles, rides, ftp), today);
  } catch {
    limits = [];
  }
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
    }
    done.add(week.week);
  }
  writeGoal({ ...goal, generatedWeeks: [...done] });
  return true;
}
