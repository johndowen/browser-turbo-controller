import type { RideSummary } from "./analysis.js";
import { localDay } from "./fitness.js";
import { foldRideFile } from "./ride.js";
import { importedServerId, type RideFileStore } from "./ridefile.js";
import { zoneOf } from "./zones.js";

export interface BaselineBands {
  readonly low: number;
  readonly tempo: number;
  readonly high: number;
}

export interface BaselineWeek {
  readonly weekStart: string;
  readonly load: number;
  readonly zones: readonly number[] | null;
  readonly bands: BaselineBands | null;
  readonly noPower: number;
  readonly notAvailable: number;
}

export interface TrainingBaseline {
  readonly ftp: number | null;
  readonly weeks: readonly BaselineWeek[];
  readonly totalZones: readonly number[] | null;
  readonly totalBands: BaselineBands | null;
}

export interface BaselineInput {
  readonly today: string;
  readonly ftp: number | null;
  readonly rides: readonly RideSummary[];
  readonly store: RideFileStore;
  readonly accountRides?: readonly RideSummary[] | undefined;
  readonly download?: ((id: string) => Promise<string[] | null>) | undefined;
}

const WEEKS = 6;
const ZONE_COUNT = 7;

const parseKey = (key: string) => {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const keyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (key: string, n: number) => {
  const d = parseKey(key);
  return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
const mondayOf = (key: string) =>
  addDays(key, -((parseKey(key).getDay() + 6) % 7));

const bandsOf = (z: readonly number[]): BaselineBands => {
  const at = (i: number) => z[i] ?? 0;
  return {
    low: at(0) + at(1),
    tempo: at(2),
    high: at(3) + at(4) + at(5) + at(6),
  };
};

function powers(lines: readonly string[]): number[] | null {
  try {
    return foldRideFile(lines)
      .samples.map((s): number | null => s.power)
      .filter((p): p is number => typeof p === "number");
  } catch {
    return null;
  }
}

export async function trainingBaseline(
  input: BaselineInput,
): Promise<TrainingBaseline> {
  const { today, ftp, store } = input;
  const current = mondayOf(today);
  const starts = Array.from({ length: WEEKS }, (_, i) =>
    addDays(current, (i - (WEEKS - 1)) * 7),
  );
  const first = starts[0] ?? current;
  const weekOf = (r: RideSummary): string | null => {
    const week = mondayOf(localDay(r.startedAt));
    return week >= first && week <= current ? week : null;
  };
  const have = new Set(
    input.rides.flatMap((r) => [r.id, importedServerId(r.id)]),
  );
  const acc = new Map(starts.map((w) => [w, newWeek()]));
  function newWeek() {
    return {
      load: 0,
      zones: Array<number>(ZONE_COUNT).fill(0),
      zoned: false,
      noPower: 0,
      notAvailable: 0,
    };
  }
  const count = (
    week: string,
    load: number | null,
    lines: readonly string[] | null,
  ) => {
    const w = acc.get(week);
    if (!w) return;
    w.load += load ?? 0;
    const ps = lines === null ? null : powers(lines);
    if (ps === null) {
      w.notAvailable += 1;
      return;
    }
    if (ps.length === 0) {
      w.noPower += 1;
      return;
    }
    if (ftp === null || ftp <= 0) return;
    w.zoned = true;
    for (const p of ps) {
      const z = zoneOf((p / ftp) * 100);
      w.zones[z] = (w.zones[z] ?? 0) + 1;
    }
  };
  for (const r of input.rides) {
    const week = weekOf(r);
    if (week) count(week, r.load, await store.read(r.id));
  }
  const seen = new Set<string>();
  for (const r of input.accountRides ?? []) {
    const week = weekOf(r);
    if (!week || have.has(r.id) || seen.has(r.id)) continue;
    seen.add(r.id);
    const lines = (await input.download?.(r.id)) ?? null;
    count(week, r.load, lines);
  }
  const hasFtp = ftp !== null && ftp > 0;
  const weeks = starts.map((weekStart): BaselineWeek => {
    const w = acc.get(weekStart) ?? newWeek();
    return {
      weekStart,
      load: w.load,
      zones: hasFtp ? w.zones : null,
      bands: hasFtp ? bandsOf(w.zones) : null,
      noPower: w.noPower,
      notAvailable: w.notAvailable,
    };
  });
  const totalZones = hasFtp
    ? Array.from({ length: ZONE_COUNT }, (_, i) =>
        weeks.reduce((s, w) => s + (w.zones?.[i] ?? 0), 0),
      )
    : null;
  return {
    ftp: hasFtp ? ftp : null,
    weeks,
    totalZones,
    totalBands: totalZones ? bandsOf(totalZones) : null,
  };
}
