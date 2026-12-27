import { zoneOf } from "./zones.js";

const DAY = 86_400_000;
const FOUR_WEEKS = 28 * DAY;

export interface FourWeekRide {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly powerBands?: Readonly<Record<string, number>> | undefined;
}

export interface FourWeekTotals {
  readonly rides: number;
  readonly hours: number;
  readonly enduranceHours?: number;
}

export type EnduranceBase = "growing" | "falling" | "steady";

export interface FourWeeksCompared {
  readonly last: FourWeekTotals;
  readonly before: FourWeekTotals;
  readonly enduranceBase?: EnduranceBase;
}

const hoursOf = (seconds: number) => Math.round((seconds / 3600) * 100) / 100;

const trendOf = (last: number, before: number): EnduranceBase => {
  if (last > before * 1.15) return "growing";
  if (last < before * 0.85) return "falling";
  return "steady";
};

export function fourWeeksCompared(
  rides: readonly FourWeekRide[],
  ride: { readonly id: string; readonly startedAt: number },
  ftp: number | null,
): FourWeeksCompared | null {
  const others = rides.filter((r) => r.id !== ride.id);
  if (!others.some((r) => r.startedAt <= ride.startedAt - 2 * FOUR_WEEKS))
    return null;
  const hasFtp = typeof ftp === "number" && Number.isFinite(ftp) && ftp > 0;
  const total = (from: number, to: number) => {
    let rideCount = 0;
    let seconds = 0;
    let enduranceSeconds = 0;
    for (const r of others) {
      if (!(r.startedAt > from && r.startedAt <= to)) continue;
      rideCount += 1;
      seconds += r.durationSeconds;
      if (hasFtp && r.powerBands)
        for (const [watts, s] of Object.entries(r.powerBands))
          if (zoneOf((Number(watts) / ftp) * 100) === 1) enduranceSeconds += s;
    }
    const totals: FourWeekTotals = {
      rides: rideCount,
      hours: hoursOf(seconds),
      ...(hasFtp ? { enduranceHours: hoursOf(enduranceSeconds) } : {}),
    };
    return { totals, enduranceSeconds };
  };
  const last = total(ride.startedAt - FOUR_WEEKS, ride.startedAt);
  const before = total(
    ride.startedAt - 2 * FOUR_WEEKS,
    ride.startedAt - FOUR_WEEKS,
  );
  return {
    last: last.totals,
    before: before.totals,
    ...(hasFtp
      ? {
          enduranceBase: trendOf(
            last.enduranceSeconds,
            before.enduranceSeconds,
          ),
        }
      : {}),
  };
}
