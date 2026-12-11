import type { StoredWorkout } from "./library.js";
import { mainZone } from "./mainZone.js";
import { BEST_DURATIONS, powerBests, type RideBests } from "./powerBests.js";
import { STARTER_WORKOUTS, type StarterWorkout } from "./starterWorkouts.js";
import { parseWorkout, planWorkout } from "./workout.js";
import { ZONES } from "./zones.js";

const DAY_MS = 86_400_000;
export const PROFILE_DAYS = 90;
export const RECENT_RIDE_DAYS = 7;
export const RECOVERY_FORM = -30;
export const MAX_SUGGESTIONS = 3;
export const WEIGHT_PROMPT = "Add your weight to compare your power";
export const RECOVERY_FIRST = "A recovery day comes first.";
export const TEST_SHORT = "Power Profile Test: Short";
export const TEST_FTP = "20-Minute FTP Test";
const NEVER_SUGGESTED = [TEST_SHORT, TEST_FTP, "Ramp Test"];

type Row = readonly [number, number, number];
const TABLE: readonly (readonly [string, readonly [Row, Row, Row, Row]])[] = [
  [
    "20–29",
    [
      [4.16, 8.75, 14.06],
      [2.88, 4.75, 6.82],
      [2.27, 3.63, 5.1],
      [1.95, 3.09, 4.32],
    ],
  ],
  [
    "30–39",
    [
      [3.94, 8.21, 13.0],
      [2.74, 4.52, 6.47],
      [2.15, 3.41, 4.73],
      [1.86, 2.93, 4.05],
    ],
  ],
  [
    "40–49",
    [
      [3.91, 7.96, 12.42],
      [2.68, 4.37, 6.21],
      [2.1, 3.28, 4.51],
      [1.83, 2.84, 3.89],
    ],
  ],
  [
    "50–59",
    [
      [3.74, 7.36, 11.32],
      [2.54, 4.05, 5.7],
      [1.99, 3.05, 4.16],
      [1.73, 2.67, 3.63],
    ],
  ],
  [
    "60–69",
    [
      [3.44, 6.56, 9.99],
      [2.34, 3.67, 5.09],
      [1.82, 2.78, 3.76],
      [1.61, 2.45, 3.32],
    ],
  ],
  [
    "70–79",
    [
      [2.85, 5.52, 8.41],
      [1.97, 3.18, 4.44],
      [1.54, 2.43, 3.34],
      [1.36, 2.16, 2.97],
    ],
  ],
];
const WOMEN_FACTORS = [0.77, 0.81, 0.88, 0.86] as const;
const WEAK_ZONES = ["Z7", "Z6", "Z5", "Z4"] as const;
const SPOKEN = ["5-second", "1-minute", "5-minute", "20-minute"] as const;

export const ZONE_SENTENCES: readonly string[] = [
  "Short all-out efforts raise your 5-second power by training your fast-twitch muscles.",
  "Hard one-minute efforts raise your 1-minute power by building your tolerance for high effort.",
  "Hard efforts of a few minutes raise your 5-minute power by lifting your aerobic ceiling.",
  "Long steady efforts near threshold raise your 20-minute power by teaching you to hold more watts for longer.",
];

export type CompareWith = "men" | "women";

export function ageGroupFor(age: number): string {
  const index = Math.min(5, Math.max(0, Math.floor(age / 10) - 2));
  return TABLE[index]?.[0] ?? "30–39";
}

export function validBirthYear(
  value: unknown,
  thisYear: number,
): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1900 &&
    value <= thisYear
    ? value
    : null;
}

export interface Missing {
  readonly label: string;
  readonly test: string;
}

export interface Weakness {
  readonly index: number;
  readonly seconds: number;
  readonly zoneId: string;
  readonly sentence: string;
}

export interface PowerProfile {
  readonly ageGroup: string;
  readonly estimated: boolean;
  readonly percentiles: readonly (number | null)[];
  readonly needsWeight: boolean;
  readonly missing: readonly Missing[];
  readonly weakest: Weakness | null;
}

export interface ProfileInput {
  readonly bests: readonly RideBests[];
  readonly now: number;
  readonly weightKg: number | null;
  readonly birthYear?: unknown;
  readonly compareWith?: unknown;
}

const windowStart = (now: number) => now - PROFILE_DAYS * DAY_MS;
const clamp = (n: number) => Math.min(99, Math.max(1, Math.round(n)));

function percentile(w: number, [b, a, t]: Row): number {
  return clamp(
    w < a ? 10 + ((w - b) * 40) / (a - b) : 50 + ((w - a) * 40) / (t - a),
  );
}

export function powerProfile(input: ProfileInput): PowerProfile {
  const year = new Date(input.now).getFullYear();
  const born = validBirthYear(input.birthYear, year);
  const group = ageGroupFor(born === null ? 30 : year - born);
  const row = TABLE.find((t) => t[0] === group)?.[1] ?? TABLE[1]?.[1] ?? [];
  const women = input.compareWith === "women";
  const inWindow = input.bests.filter(
    (r) => r.startedAt > windowStart(input.now),
  );
  const best = powerBests(inWindow, null);
  const needsWeight = input.weightKg === null;
  const missing: Missing[] = best.flatMap((b, k) =>
    b.best
      ? []
      : [
          {
            label: BEST_DURATIONS[k]?.label ?? b.label,
            test: k === 3 ? TEST_FTP : TEST_SHORT,
          },
        ],
  );
  const percentiles = best.map((b, k) => {
    if (!b.best || input.weightKg === null) return null;
    const [lo = 0, mid = 1, hi = 2] = row[k] ?? [];
    const f = women ? (WOMEN_FACTORS[k] ?? 1) : 1;
    return percentile(b.best.watts / input.weightKg, [lo * f, mid * f, hi * f]);
  });
  let weakest: Weakness | null = null;
  if (!needsWeight && missing.length === 0) {
    let k = 0;
    percentiles.forEach((p, i) => {
      if ((p ?? 100) < (percentiles[k] ?? 100)) k = i;
    });
    const zoneId = WEAK_ZONES[k] ?? "Z4";
    const zone = ZONES.find((z) => z.id === zoneId);
    weakest = {
      index: k,
      seconds: BEST_DURATIONS[k]?.seconds ?? 0,
      zoneId,
      sentence: `Your ${SPOKEN[k]} power is your weakest area: ${zoneId} ${zone?.name ?? ""}.`,
    };
  }
  return {
    ageGroup: group,
    estimated: women,
    percentiles,
    needsWeight,
    missing,
    weakest,
  };
}

export interface WeaknessSuggestion {
  readonly key: string;
  readonly name: string;
  readonly source: "starter" | "saved";
  readonly id: string;
  readonly why: string;
}

export interface RideFact {
  readonly name: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
}

export interface AdviceInput extends ProfileInput {
  readonly rides: readonly RideFact[];
  readonly own: readonly StoredWorkout[];
  readonly ftp: number | null;
  readonly thresholdHeartRate: number | null;
  readonly form: number | null;
  readonly starters?: readonly StarterWorkout[];
}

export interface PowerAdvice {
  readonly profile: PowerProfile;
  readonly recoveryFirst: boolean;
  readonly suggestions: readonly WeaknessSuggestion[];
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

export function powerAdvice(input: AdviceInput): PowerAdvice {
  const profile = powerProfile(input);
  const weak = profile.weakest;
  const recoveryFirst =
    weak !== null && input.form !== null && input.form < RECOVERY_FORM;
  if (!weak || recoveryFirst)
    return { profile, recoveryFirst, suggestions: [] };
  const wanted = weak.zoneId === "Z4" ? ["Z4", "SS"] : [weak.zoneId];
  const sentence = ZONE_SENTENCES[weak.index] ?? "";
  const recent = input.rides.filter(
    (r) => r.startedAt > windowStart(input.now),
  );
  const mid = median(recent.map((r) => r.durationSeconds));
  const lately = new Set(
    input.rides
      .filter((r) => r.startedAt > input.now - RECENT_RIDE_DAYS * DAY_MS)
      .map((r) => r.name),
  );
  const seconds = (text: string) => {
    const p = parseWorkout(text, input.thresholdHeartRate);
    return p.ok ? planWorkout(p.workout, input.ftp).durationSeconds : 0;
  };
  const candidates = [
    ...(input.starters ?? STARTER_WORKOUTS)
      .filter((w) => wanted.includes(w.type))
      .map((w) => ({
        key: `starter:${w.id}`,
        name: w.name,
        source: "starter" as const,
        id: w.id,
        why: `${w.purpose} ${sentence}`,
        text: w.text,
      })),
    ...input.own
      .filter((w) => {
        const z = mainZone(w.text, input.ftp, input.thresholdHeartRate);
        return z !== null && wanted.includes(z.id);
      })
      .map((w) => ({
        key: `saved:${w.id}`,
        name: w.name,
        source: "saved" as const,
        id: w.id,
        why: sentence,
        text: w.text,
      })),
  ]
    .filter((c) => !NEVER_SUGGESTED.includes(c.name))
    .map((c, order) => ({
      c,
      order,
      diff: mid === null ? 0 : Math.abs(seconds(c.text) - mid),
      late: lately.has(c.name),
    }));
  const ranked = candidates.sort(
    (a, b) =>
      Number(a.late) - Number(b.late) || a.diff - b.diff || a.order - b.order,
  );
  return {
    profile,
    recoveryFirst: false,
    suggestions: ranked.slice(0, MAX_SUGGESTIONS).map(({ c }) => ({
      key: c.key,
      name: c.name,
      source: c.source,
      id: c.id,
      why: c.why,
    })),
  };
}
