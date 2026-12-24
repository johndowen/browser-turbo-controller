export const SAME_RIDE_WINDOW_MS = 2 * 60 * 1000;

export const startsSameRide = (a: number, b: number): boolean =>
  Math.abs(a - b) <= SAME_RIDE_WINDOW_MS;

const SAME_RIDE_ROUNDING_SECONDS = 2;

export interface RideFingerprint {
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly loadSource?: string;
  readonly laps?: readonly number[] | null;
}

export type RideMatch = "same" | "possible" | "different";

const dayOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const closeEnough = (a: number, b: number): boolean =>
  Math.abs(a - b) <= SAME_RIDE_ROUNDING_SECONDS;

export const matchRides = (
  a: RideFingerprint,
  b: RideFingerprint,
): RideMatch => {
  if (startsSameRide(a.startedAt, b.startedAt)) return "same";
  if (dayOf(a.startedAt) !== dayOf(b.startedAt)) return "different";
  if (!closeEnough(a.durationSeconds, b.durationSeconds)) return "different";
  if (
    a.load !== null &&
    b.load !== null &&
    a.loadSource !== undefined &&
    a.loadSource === b.loadSource &&
    Math.abs(a.load - b.load) > 1
  )
    return "different";
  if (a.laps && b.laps) {
    if (a.laps.length !== b.laps.length) return "different";
    if (!a.laps.every((l, i) => closeEnough(l, b.laps?.[i] ?? Number.NaN)))
      return "different";
  }
  return "possible";
};

export const isSameRide = (a: RideFingerprint, b: RideFingerprint): boolean =>
  matchRides(a, b) !== "different";
