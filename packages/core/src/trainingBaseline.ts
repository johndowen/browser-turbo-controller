import type { RideSummary } from "./analysis.js";
import { isOutdoorRideId, readOutdoorRide } from "./outdoorStore.js";
import { foldRideFile } from "./ride.js";
import { zoneOf } from "./zones.js";

const WEEKS = 6;

export interface BaselineRide {
  readonly summary: RideSummary;
  readonly lines: readonly string[] | null;
  readonly stored?: "pending" | "none" | Readonly<Record<string, number>>;
}

export interface BaselineBands {
  readonly z1z2: number;
  readonly z3: number;
  readonly z4plus: number;
}

export interface BaselineWeek {
  readonly start: string;
  readonly load: number;
  readonly noPower: number;
  readonly notAvailable: number;
  readonly powered?: number;
  readonly zones?: readonly number[];
  readonly bands?: BaselineBands;
}

export interface TrainingBaseline {
  readonly hasFtp: boolean;
  readonly weeks: readonly BaselineWeek[];
  readonly total: BaselineWeek;
}

interface PowerSample {
  readonly ts: number;
  readonly power: number | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const key = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k: string) => {
  const [y = 0, m = 1, d = 1] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (k: string, n: number) => {
  const d = parse(k);
  return key(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
const mondayOf = (k: string) => addDays(k, -((parse(k).getDay() + 6) % 7));

const samplesOf = (
  id: string,
  lines: readonly string[],
): readonly PowerSample[] | null => {
  if (isOutdoorRideId(id)) return readOutdoorRide(lines)?.samples ?? null;
  const state = foldRideFile(lines);
  return state.samples;
};

const bandsOf = (z: readonly number[]): BaselineBands => ({
  z1z2: (z[0] ?? 0) + (z[1] ?? 0),
  z3: z[2] ?? 0,
  z4plus: z.slice(3).reduce((a, b) => a + b, 0),
});

const emptyWeek = () => ({
  load: 0,
  noPower: 0,
  notAvailable: 0,
  powered: 0,
  zones: [0, 0, 0, 0, 0, 0, 0],
});

export function trainingBaseline(input: {
  rides: readonly BaselineRide[];
  ftp: number | null;
  today: string;
}): TrainingBaseline {
  const { rides, ftp, today } = input;
  const ftpValue = ftp !== null && ftp > 0 ? ftp : null;
  const hasFtp = ftpValue !== null;
  const current = mondayOf(today);
  const starts = Array.from({ length: WEEKS }, (_, i) =>
    addDays(current, (i - WEEKS + 1) * 7),
  );
  const acc = starts.map(emptyWeek);
  for (const { summary, lines, stored } of rides) {
    const week = starts.indexOf(mondayOf(key(new Date(summary.startedAt))));
    const a = acc[week];
    if (!a) continue;
    a.load += summary.load ?? 0;
    if (stored !== undefined) {
      if (stored === "pending") continue;
      if (stored === "none") {
        a.noPower++;
        continue;
      }
      a.powered++;
      if (ftpValue === null) continue;
      for (const [watts, seconds] of Object.entries(stored)) {
        const z = zoneOf((Number(watts) / ftpValue) * 100);
        a.zones[z] = (a.zones[z] ?? 0) + seconds;
      }
      continue;
    }
    if (lines === null) {
      a.notAvailable++;
      continue;
    }
    let samples: readonly PowerSample[] | null = null;
    try {
      samples = samplesOf(summary.id, lines);
    } catch {
      a.notAvailable++;
      continue;
    }
    if (!samples?.some((s) => s.power !== null)) {
      a.noPower++;
      continue;
    }
    a.powered++;
    if (ftpValue === null) continue;
    for (const s of samples) {
      if (s.power === null) continue;
      const z = zoneOf((s.power / ftpValue) * 100);
      a.zones[z] = (a.zones[z] ?? 0) + 1;
    }
  }
  const week = (start: string, a: (typeof acc)[number]): BaselineWeek => ({
    start,
    load: a.load,
    noPower: a.noPower,
    notAvailable: a.notAvailable,
    powered: a.powered,
    ...(hasFtp ? { zones: a.zones, bands: bandsOf(a.zones) } : {}),
  });
  const sum = (f: (a: (typeof acc)[number]) => number) =>
    acc.reduce((t, a) => t + f(a), 0);
  const zones = [0, 1, 2, 3, 4, 5, 6].map((i) => sum((a) => a.zones[i] ?? 0));
  return {
    hasFtp,
    weeks: starts.map((s, i) => week(s, acc[i] ?? emptyWeek())),
    total: week("total", {
      load: sum((a) => a.load),
      noPower: sum((a) => a.noPower),
      notAvailable: sum((a) => a.notAvailable),
      powered: sum((a) => a.powered),
      zones,
    }),
  };
}
