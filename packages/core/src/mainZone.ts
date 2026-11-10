/**
 * Main Zone and Duration band (see GLOSSARY.md "Zone"). Both are computed on
 * demand and never stored. Pure and DOM-free.
 */
import { parseWorkout, planWorkout } from "./workout.js";
import { ZONES, type Zone, zoneOf } from "./zones.js";

/** A Zone counts as the Main Zone once it holds this share of the time. */
const MAIN_ZONE_SHARE = 0.1;

/**
 * The Main Zone of a Workout written in the notation: the highest Zone in which
 * it spends at least 10% of its time, counting each second of a Ramp at its own
 * power. A Workout with no such Zone above the lowest has the lowest. Null when
 * the text is not a Workout, empty, or has watts Steps and no FTP to resolve
 * them against.
 */
export function mainZone(text: string, ftp: number | null = null): Zone | null {
  const parsed = parseWorkout(text);
  if (!parsed.ok) return null;
  const plan = planWorkout(parsed.workout, ftp);
  if (!plan.percent || plan.percent.length === 0) return null;
  const seconds = ZONES.map(() => 0);
  for (const p of plan.percent) {
    const zone = zoneOf(p);
    seconds[zone] = (seconds[zone] ?? 0) + 1;
  }
  const needed = plan.percent.length * MAIN_ZONE_SHARE;
  for (let i = ZONES.length - 1; i > 0; i--)
    if ((seconds[i] ?? 0) >= needed - 1e-9) return ZONES[i] ?? null;
  return ZONES[0] ?? null;
}

export interface DurationBand {
  readonly id: string;
  readonly label: string;
}

/** The five Duration bands, shortest first. */
export const DURATION_BANDS: readonly DurationBand[] = [
  { id: "under-30", label: "Under 30" },
  { id: "30-45", label: "30 to 45" },
  { id: "45-60", label: "45 to 60" },
  { id: "60-90", label: "60 to 90" },
  { id: "over-90", label: "Over 90" },
];

/**
 * The Duration band for a length in seconds. Every lower boundary belongs to
 * the longer band (exactly 30 minutes is "30 to 45"), except that exactly 90
 * minutes stays in "60 to 90" and only longer is "Over 90".
 */
export function durationBand(durationSeconds: number): DurationBand {
  const minutes = durationSeconds / 60;
  let index: number;
  if (minutes < 30) index = 0;
  else if (minutes < 45) index = 1;
  else if (minutes < 60) index = 2;
  else if (minutes <= 90) index = 3;
  else index = 4;
  return DURATION_BANDS[index] as DurationBand;
}
