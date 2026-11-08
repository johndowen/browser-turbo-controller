// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { ZONES, zoneOf } from "./zones.js";

/**
 * Headline numbers for a per-second power series. The same calculation serves
 * the planned timeline (Workout editor preview) and recorded samples (Analysis),
 * so planned and ridden figures are directly comparable.
 */
export interface PowerStats {
  readonly durationSeconds: number;
  readonly averagePower: number;
  readonly normalizedPower: number;
  /** Normalized power divided by average power. */
  readonly variability: number;
  /** Normalized power divided by FTP. */
  readonly intensityFactor: number;
  /**
   * IF squared x hours x 100, as an exact value. How it is shown is undecided:
   * intervals.icu appears to display a truncated whole number, which is unverified.
   */
  readonly load: number;
  readonly workKj: number;
  readonly workAboveFtpKj: number;
  /** Seconds spent in each Zone, indexed like ZONES. */
  readonly zoneSeconds: readonly number[];
}

const WINDOW = 30;

/**
 * Normalized power: a 30 s simple moving average over the whole series, ignoring
 * the first 29 seconds, raised to the fourth power, averaged, then the fourth root.
 * Zero-power samples count. Under 30 s there is no window, so it falls back to
 * average power; this matches no verified intervals.icu behaviour and is an assumption.
 */
function normalizedPower(watts: readonly number[], average: number): number {
  if (watts.length < WINDOW) return average;
  let window = 0;
  let sumOfFourthPowers = 0;
  for (let i = 0; i < watts.length; i++) {
    window += watts[i]!;
    if (i >= WINDOW) window -= watts[i - WINDOW]!;
    if (i >= WINDOW - 1) sumOfFourthPowers += (window / WINDOW) ** 4;
  }
  return (sumOfFourthPowers / (watts.length - WINDOW + 1)) ** 0.25;
}

/** Returns null for an empty series, which has no meaningful numbers. */
export function calculate(
  watts: readonly number[],
  ftp: number,
): PowerStats | null {
  const n = watts.length;
  if (n === 0) return null;

  let sum = 0;
  let aboveFtp = 0;
  const zoneSeconds = ZONES.map(() => 0);
  for (const p of watts) {
    sum += p;
    aboveFtp += Math.max(0, p - ftp);
    zoneSeconds[zoneOf((p / ftp) * 100)]!++;
  }

  const averagePower = sum / n;
  const np = normalizedPower(watts, averagePower);
  const intensityFactor = np / ftp;
  return {
    durationSeconds: n,
    averagePower,
    normalizedPower: np,
    variability: np / averagePower,
    intensityFactor,
    load: intensityFactor ** 2 * (n / 3600) * 100,
    workKj: sum / 1000,
    workAboveFtpKj: aboveFtp / 1000,
    zoneSeconds,
  };
}
