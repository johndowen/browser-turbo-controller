// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { ZONES, zoneOf } from "./zones.js";

export interface PowerStats {
  readonly durationSeconds: number;
  readonly averagePower: number;
  readonly normalizedPower: number;
  readonly variability: number;
  readonly intensityFactor: number;
  readonly load: number;
  readonly workKj: number;
  readonly workAboveFtpKj: number;
  readonly zoneSeconds: readonly number[];
}

const WINDOW = 30;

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
