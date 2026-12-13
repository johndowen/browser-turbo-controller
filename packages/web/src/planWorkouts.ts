import {
  bandLimits,
  generateWeekWorkouts,
  type Library,
  listRides,
  type RideFileStore,
  storedEfforts,
} from "@turbo/core";
import { riderSettings } from "./accountSettings.js";
import { readGoal } from "./ftpGoal.js";

const KEY = "turbo.generatedWeeks";
const AHEAD_DAYS = 7;
const DAY_MS = 86_400_000;

const days = (k: string) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};

function readDone(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function generatePlanWeek(input: {
  library: Library;
  rideFiles: RideFileStore;
  today: string;
}): Promise<boolean> {
  const { library, rideFiles, today } = input;
  const goal = readGoal();
  const ftp = riderSettings(library).ftp ?? null;
  if (!goal || ftp === null) return false;
  const week = goal.outline.find(
    (w) =>
      days(w.start) >= days(today) && days(w.start) - days(today) <= AHEAD_DAYS,
  );
  if (!week) return false;
  const done = readDone();
  if (done.includes(week.start)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify([...done, week.start]));
  } catch {
    return false;
  }
  const rides = await listRides(rideFiles);
  const found = bandLimits(await storedEfforts(rideFiles, rides, ftp), today);
  const limit = (b: "Z4" | "Z5" | "Z6") =>
    found.find((l) => l.band === b)?.seconds ?? null;
  const end = days(week.start) + 6;
  const taken = library.plans
    .filter((p) => days(p.date) >= days(week.start) && days(p.date) <= end)
    .map((p) => ({ date: p.date, load: p.load ?? 0 }));
  const made = generateWeekWorkouts({
    week,
    ftp,
    limits: { Z4: limit("Z4"), Z5: limit("Z5"), Z6: limit("Z6") },
    taken,
  });
  for (const w of made) {
    const saved = await library.create(w.name, w.text);
    if (saved.ok) await library.planWorkout(w.date, w.name, w.text);
  }
  return made.length > 0;
}
