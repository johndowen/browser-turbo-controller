import type { BandLimit, DecouplingBand } from "./decoupling.js";
import { type FtpTestMinutes, ftpTestWorkoutText } from "./ftpRetest.js";
import { estimatePlanLoad } from "./plannedWorkouts.js";
import type { PlanWeek } from "./trainingPlan.js";

export const STANDARD_INTERVAL_SECONDS: Record<DecouplingBand, number> = {
  Z4: 600,
  Z5: 180,
  Z6: 60,
};
export const INTERVAL_GROWTH = 1.1;
export const PLAN_BLOCK_WEEKS = 4;
const Z4_PERCENT = 98;
const Z5_PERCENT = 112;
const Z2_PERCENT = 72;
const RECOVERY_PERCENT = 60;
const MIN_SESSION_MINUTES = 30;
const MAX_SESSION_MINUTES = 240;

export interface GeneratedWorkout {
  readonly date: string;
  readonly name: string;
  readonly text: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (k: string, n: number) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  const e = new Date(y, m - 1, d + n);
  return `${e.getFullYear()}-${pad(e.getMonth() + 1)}-${pad(e.getDate())}`;
};

export const blockWeekOf = (week: number) =>
  ((week - 1) % PLAN_BLOCK_WEEKS) + 1;

export function intervalMinutes(
  band: DecouplingBand,
  limits: readonly BandLimit[],
  blockWeek: number,
): number {
  const limit = limits.find((l) => l.band === band)?.seconds ?? null;
  const base = limit ?? STANDARD_INTERVAL_SECONDS[band];
  return Math.max(
    1,
    Math.round((base / 60) * INTERVAL_GROWTH ** (blockWeek - 1)),
  );
}

const step = (minutes: number, percent: number) => `-${minutes}m ${percent}%`;

const sets = (
  count: number,
  minutes: number,
  percent: number,
  restMinutes: number,
) => {
  const lines = [step(10, 55)];
  for (let i = 0; i < count; i++) {
    lines.push(step(minutes, percent));
    if (i < count - 1) lines.push(step(restMinutes, 50));
  }
  lines.push(step(5, 50));
  return lines.join("\n");
};

interface Session {
  readonly day: number;
  readonly name: string;
  readonly text: string;
  readonly hardMinutes: number;
}

export function generateWeekWorkouts(input: {
  readonly week: PlanWeek;
  readonly ftp: number;
  readonly limits: readonly BandLimit[];
  readonly testMinutes: FtpTestMinutes;
}): GeneratedWorkout[] {
  const { week, ftp, limits, testMinutes } = input;
  const load = (text: string) => estimatePlanLoad(text, ftp) ?? 0;
  const at = (day: number, name: string, text: string): GeneratedWorkout => ({
    date: addDays(week.start, day),
    name,
    text,
  });
  const test = week.retest
    ? at(6, `${testMinutes}-Minute FTP Test`, ftpTestWorkoutText(testMinutes))
    : null;
  const fixed = test ? load(test.text) : 0;
  const endurance = (percent: number, minutes: number) =>
    `${step(minutes, percent)}`;

  const fill = (
    hard: Session[],
    easyDays: number[],
    percent: number,
    namePrefix: string,
  ): GeneratedWorkout[] => {
    const hardLoad = hard.reduce((t, s) => t + load(s.text), 0);
    const remaining = week.targetLoad - fixed - hardLoad;
    const total = (m: number) => load(endurance(percent, m)) * easyDays.length;
    let lo = MIN_SESSION_MINUTES;
    let hi = MAX_SESSION_MINUTES;
    if (total(lo) >= remaining) hi = lo;
    else
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (total(mid) > remaining) hi = mid;
        else lo = mid;
      }
    const minutes = lo;
    return [
      ...hard.map((s) => at(s.day, s.name, s.text)),
      ...easyDays.map((d) =>
        at(d, `${namePrefix} ${minutes} min`, endurance(percent, minutes)),
      ),
    ];
  };

  if (week.emphasis === "build") {
    const bw = blockWeekOf(week.week);
    const z4 = intervalMinutes("Z4", limits, bw);
    const z5 = intervalMinutes("Z5", limits, bw);
    const z4Known = limits.find((l) => l.band === "Z4")?.seconds != null;
    const z5Known = limits.find((l) => l.band === "Z5")?.seconds != null;
    const suffix = (known: boolean) => (known ? " at your limit" : "");
    const build = (z4Count: number, z5Count: number): Session[] => [
      {
        day: 0,
        name: `Threshold ${z4Count}x${z4}${suffix(z4Known)}`,
        text: sets(z4Count, z4, Z4_PERCENT, 5),
        hardMinutes: z4Count * z4,
      },
      {
        day: 2,
        name: `VO2max ${z5Count}x${z5}${suffix(z5Known)}`,
        text: sets(z5Count, z5, Z5_PERCENT, Math.max(3, z5)),
        hardMinutes: z5Count * z5,
      },
    ];
    let best: GeneratedWorkout[] = [];
    for (let z4Count = 3; z4Count <= 6; z4Count++) {
      const out = fill(build(z4Count, 4), [3, 5, 6], Z2_PERCENT, "Endurance");
      best = out;
      const hardTime = build(z4Count, 4).reduce((t, s) => t + s.hardMinutes, 0);
      const all = out.reduce((t, w) => t + minutesOf(w.text), 0);
      if (hardTime >= week.z4plusShare * all) {
        const sum = out.reduce((t, w) => t + load(w.text), 0);
        if (sum >= week.targetLoad * 0.9) break;
      }
    }
    return best;
  }

  const easy = fill(
    [],
    test ? [0, 2, 4] : [0, 2, 4, 6],
    RECOVERY_PERCENT,
    "Recovery",
  );
  return test ? [...easy, test] : easy;
}

const minutesOf = (text: string) =>
  text
    .split("\n")
    .reduce((t, l) => t + Number(/^-(\d+)m/.exec(l)?.[1] ?? 0), 0);
