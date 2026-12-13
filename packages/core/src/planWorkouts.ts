import { estimatePlanLoad } from "./plannedWorkouts.js";
import type { PlanWeek } from "./trainingPlan.js";
import { ZONES } from "./zones.js";

export interface BandLimitsSeconds {
  readonly Z4: number | null;
  readonly Z5: number | null;
  readonly Z6: number | null;
}

export interface GeneratedWorkout {
  readonly date: string;
  readonly name: string;
  readonly text: string;
  readonly load: number;
}

export interface WeekInput {
  readonly week: PlanWeek;
  readonly ftp: number;
  readonly limits: BandLimitsSeconds;
  readonly taken: readonly { readonly date: string; readonly load: number }[];
}

export const STANDARD_Z4_MINUTES = 10;
const GROWTH = 1.1;
const BLOCK_WEEKS = 4;
const MAX_REPS_PER_WORKOUT = 5;
const WORK_PERCENT = 100;
const ENDURANCE_PERCENT = 65;
const MAX_SEARCH = 40;

const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

export const z4Minutes = (week: number, limit: number | null): number => {
  const k = ((week - 1) % BLOCK_WEEKS) + 1;
  if (limit === null) return STANDARD_Z4_MINUTES;
  return Math.round((limit / 60) * GROWTH ** (k - 1));
};

const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name ?? id;

const enduranceText = (minutes: number) =>
  `Endurance\n-${minutes}m ${ENDURANCE_PERCENT}%\n`;

const intervalText = (reps: number, minutes: number) =>
  `Warmup\n-10m 55%\n\nThreshold\n${reps}x\n-${minutes}m ${WORK_PERCENT}%\n-5m 50%\n\nCooldown\n-5m 50%\n`;

const loadOf = (text: string, ftp: number) => estimatePlanLoad(text, ftp) ?? 0;

function solveMinutes(
  target: number,
  make: (minutes: number) => string,
  ftp: number,
): number {
  let lo = 1;
  let hi = 1200;
  for (let i = 0; i < MAX_SEARCH && hi - lo > 1; i++) {
    const mid = Math.floor((lo + hi) / 2);
    if (loadOf(make(mid), ftp) > target) hi = mid;
    else lo = mid;
  }
  return Math.abs(loadOf(make(lo), ftp) - target) <=
    Math.abs(loadOf(make(hi), ftp) - target)
    ? lo
    : hi;
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function freeDays(
  start: string,
  taken: readonly { date: string }[],
  excludeLast: boolean,
): string[] {
  const order = [1, 3, 5, 0, 4, 2, 6];
  const used = new Set(taken.map((t) => t.date));
  return order
    .filter((d) => !(excludeLast && d === 6))
    .map((d) => addDays(start, d))
    .filter((d) => !used.has(d));
}

function recoveryWeek(input: WeekInput, target: number): GeneratedWorkout[] {
  const days = freeDays(input.week.start, input.taken, true).slice(0, 4).sort();
  if (days.length === 0) return [];
  const each = target / days.length;
  const minutes = solveMinutes(each, enduranceText, input.ftp);
  const text = enduranceText(minutes);
  return days.map((date) => ({
    date,
    name: `${zoneName("Z2")} ${minutes} min`,
    text,
    load: loadOf(text, input.ftp),
  }));
}

function buildWeek(input: WeekInput, target: number): GeneratedWorkout[] {
  const { week, ftp } = input;
  const minutes = z4Minutes(week.week, input.limits.Z4);
  const days = freeDays(week.start, input.taken, false);
  if (days.length === 0) return [];
  const hardSlots = Math.min(2, Math.max(1, days.length - 1));
  let best: { diff: number; plan: GeneratedWorkout[] } | null = null;
  for (let reps = 1; reps <= hardSlots * MAX_REPS_PER_WORKOUT; reps++) {
    const split = Array.from(
      { length: hardSlots },
      (_, i) => Math.floor(reps / hardSlots) + (i < reps % hardSlots ? 1 : 0),
    ).filter((n) => n > 0);
    const hard = split.map((n) => intervalText(n, minutes));
    const hardLoad = sum(hard.map((t) => loadOf(t, ftp)));
    const enduranceSlots = Math.min(2, days.length - split.length);
    if (enduranceSlots < 1) continue;
    const each = Math.max(0, (target - hardLoad) / enduranceSlots);
    const em = solveMinutes(each, enduranceText, ftp);
    const et = enduranceText(em);
    const hardTime = reps * minutes;
    const total =
      split.length * 20 + split.reduce((a, n) => a + n * 5, 0) + hardTime;
    const share = hardTime / (total + enduranceSlots * em);
    const diff = Math.abs(share - week.z4plusShare);
    if (best !== null && diff >= best.diff) continue;
    const texts = [
      ...hard.map((text, i) => ({
        text,
        name: `${zoneName("Z4")} ${split[i]}x${minutes} at your limit`,
      })),
      ...Array.from({ length: enduranceSlots }, () => ({
        text: et,
        name: `${zoneName("Z2")} ${em} min`,
      })),
    ];
    best = {
      diff,
      plan: texts.map((t, i) => ({
        date: days[i] ?? "",
        name: t.name,
        text: t.text,
        load: loadOf(t.text, ftp),
      })),
    };
  }
  return (best?.plan ?? []).sort((a, b) => a.date.localeCompare(b.date));
}

export function generateWeekWorkouts(input: WeekInput): GeneratedWorkout[] {
  const target = Math.max(
    0,
    input.week.targetLoad - sum(input.taken.map((t) => t.load)),
  );
  return input.week.emphasis === "build"
    ? buildWeek(input, target)
    : recoveryWeek(input, target);
}
