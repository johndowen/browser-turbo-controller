// biome-ignore-all lint/complexity/useOptionalChain: existing explicit checks; separate cleanup
import { calculate } from "./calc.js";

export type OutdoorLoadMethod = "power" | "heart rate" | "none" | "manual";

export interface OutdoorLoad {
  readonly load: number;
  readonly method: OutdoorLoadMethod;
  readonly ftp: number | null;
  readonly thresholdHeartRate: number | null;
}

export interface OutdoorRideData {
  readonly watts?: readonly number[] | null;
  readonly heartRates?: readonly number[] | null;
  readonly durationSeconds?: number;
}

export interface Thresholds {
  readonly ftp?: number | null;
  readonly thresholdHeartRate?: number | null;
}

const valid = (n: number | null | undefined): n is number =>
  n !== null && n !== undefined && Number.isFinite(n) && n > 0;

const usableThresholds = (thresholds: Thresholds) => ({
  ftp: valid(thresholds.ftp) ? thresholds.ftp : null,
  thresholdHeartRate: valid(thresholds.thresholdHeartRate)
    ? thresholds.thresholdHeartRate
    : null,
});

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
