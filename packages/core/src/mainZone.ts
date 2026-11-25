import { parseWorkout, planWorkout } from "./workout.js";
import { ZONES, type Zone, zoneOf } from "./zones.js";

export const SWEET_SPOT: Zone = {
  id: "SS",
  name: "Sweet Spot",
  colour: "#ad6c17",
};

export const WORKOUT_TYPES: readonly Zone[] = [
  ...ZONES.slice(0, 3),
  SWEET_SPOT,
  ...ZONES.slice(3),
];

export function starterType(starter: { readonly type: string }): Zone | null {
  return WORKOUT_TYPES.find((t) => t.id === starter.type) ?? null;
}

const MAIN_ZONE_SHARE = 0.1;

export function mainZone(
  text: string,
  ftp: number | null = null,
  thresholdHeartRate: number | null = null,
): Zone | null {
  const parsed = parseWorkout(text, thresholdHeartRate);
  if (!parsed.ok) return null;
  const plan = planWorkout(parsed.workout, ftp);
  return mainZoneOfPercent(plan.percent);
}

export function mainZoneOfPercent(
  percent: readonly number[] | null,
): Zone | null {
  if (!percent || percent.length === 0) return null;
  const seconds = ZONES.map(() => 0);
  for (const p of percent) {
    const zone = zoneOf(p);
    seconds[zone] = (seconds[zone] ?? 0) + 1;
  }
  const needed = percent.length * MAIN_ZONE_SHARE;
  for (let i = ZONES.length - 1; i > 0; i--)
    if ((seconds[i] ?? 0) >= needed - 1e-9) return ZONES[i] ?? null;
  return ZONES[0] ?? null;
}

export function hasHeartRateStep(
  text: string,
  thresholdHeartRate: number | null = null,
): boolean {
  const parsed = parseWorkout(text, thresholdHeartRate);
  return parsed.ok && parsed.workout.steps.some((s) => s.heartRate);
}

export interface DurationBand {
  readonly id: string;
  readonly label: string;
}

export const DURATION_BANDS: readonly DurationBand[] = [
  { id: "under-30", label: "Under 30" },
  { id: "30-45", label: "30 to 45" },
  { id: "45-60", label: "45 to 60" },
  { id: "60-90", label: "60 to 90" },
  { id: "90-120", label: "90 to 120" },
  { id: "over-120", label: "Over 120" },
];

export function durationBand(durationSeconds: number): DurationBand {
  const minutes = durationSeconds / 60;
  let index: number;
  if (minutes < 30) index = 0;
  else if (minutes < 45) index = 1;
  else if (minutes < 60) index = 2;
  else if (minutes <= 90) index = 3;
  else if (minutes <= 120) index = 4;
  else index = 5;
  return DURATION_BANDS[index] as DurationBand;
}
