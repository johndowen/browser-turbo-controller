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
    let count = 0;
    let seconds = 0;
    let endurance = 0;
    for (const r of others) {
      if (!(r.startedAt > from && r.startedAt <= to)) continue;
      count += 1;
      seconds += r.durationSeconds;
      if (hasFtp && r.powerBands)
        for (const [watts, s] of Object.entries(r.powerBands))
          if (Number(watts) < ftp * 0.75) endurance += s;
    }
    return {
      rides: count,
      hours: hoursOf(seconds),
      raw: endurance,
      ...(hasFtp ? { enduranceHours: hoursOf(endurance) } : {}),
    };
  };
  const a = total(ride.startedAt - FOUR_WEEKS, ride.startedAt);
  const b = total(ride.startedAt - 2 * FOUR_WEEKS, ride.startedAt - FOUR_WEEKS);
  const strip = ({ raw: _raw, ...rest }: typeof a): FourWeekTotals => rest;
  let enduranceBase: EnduranceBase | undefined;
  if (hasFtp)
    enduranceBase =
      a.raw > b.raw * 1.1
        ? "growing"
        : a.raw < b.raw * 0.9
          ? "falling"
          : "steady";
  return {
    last: strip(a),
    before: strip(b),
    ...(enduranceBase ? { enduranceBase } : {}),
  };
}
