// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
/**
 * Load of an Outdoor Ride (see GLOSSARY.md). Calculated once, from power when the
 * Ride has any, otherwise estimated from heart rate against the Rider's Threshold
 * Heart Rate, otherwise "no Load". The method and the FTP and Threshold Heart Rate
 * in effect are kept with the result, so a later change to either never alters it.
 */
import { calculate } from "./calc.js";

export type OutdoorLoadMethod = "power" | "heart rate" | "none" | "manual";

export interface OutdoorLoad {
  /** Load counted towards Fitness; zero for "none" until the Rider enters one by hand. */
  readonly load: number;
  readonly method: OutdoorLoadMethod;
  /** FTP in effect when calculated, or null when it was not set. */
  readonly ftp: number | null;
  /** Threshold Heart Rate in effect when calculated, or null when it was not set. */
  readonly thresholdHeartRate: number | null;
}

export interface OutdoorRideData {
  /** Power in watts, one value per second; null or empty when the Ride has none. */
  readonly watts?: readonly number[] | null;
  /** Heart rate in beats per minute, one value per second. */
  readonly heartRates?: readonly number[] | null;
  /** Moving time in seconds; defaults to the number of heart rate values. */
  readonly durationSeconds?: number;
}

export interface Thresholds {
  readonly ftp?: number | null;
  readonly thresholdHeartRate?: number | null;
}

const valid = (n: number | null | undefined): n is number =>
  n !== null && n !== undefined && Number.isFinite(n) && n > 0;

/** The thresholds as stored: a value that is missing or not a positive number becomes null. */
const usableThresholds = (thresholds: Thresholds) => ({
  ftp: valid(thresholds.ftp) ? thresholds.ftp : null,
  thresholdHeartRate: valid(thresholds.thresholdHeartRate)
    ? thresholds.thresholdHeartRate
    : null,
});

/**
 * Calculate the Load of an Outdoor Ride. Power wins when present and an FTP is set;
 * then heart rate with a Threshold Heart Rate (IF = average heart rate / Threshold
 * Heart Rate, Load = IF² × hours × 100); otherwise "none".
 */
export function outdoorLoad(
  ride: OutdoorRideData,
  thresholds: Thresholds,
): OutdoorLoad {
  const { ftp, thresholdHeartRate: thr } = usableThresholds(thresholds);

  if (ftp !== null && ride.watts && ride.watts.some((w) => w > 0)) {
    const stats = calculate(ride.watts, ftp);
    if (stats)
      return {
        load: stats.load,
        method: "power",
        ftp,
        thresholdHeartRate: thr,
      };
  }

  const hr = (ride.heartRates ?? []).filter((h) => h > 0);
  if (thr !== null && hr.length > 0) {
    const seconds = ride.durationSeconds ?? hr.length;
    const average = hr.reduce((a, b) => a + b, 0) / hr.length;
    return {
      load: (average / thr) ** 2 * (seconds / 3600) * 100,
      method: "heart rate",
      ftp,
      thresholdHeartRate: thr,
    };
  }

  return { load: 0, method: "none", ftp, thresholdHeartRate: thr };
}

/** A Load the Rider entered by hand, with the thresholds in effect at the time. */
export function manualOutdoorLoad(
  load: number,
  thresholds: Thresholds,
): OutdoorLoad {
  return {
    load: Number.isFinite(load) ? Math.max(0, load) : 0,
    method: "manual",
    ...usableThresholds(thresholds),
  };
}
