/**
 * Validation of the Rider's own numbers (FTP, weight, Threshold Heart Rate and
 * the starting Fitness and Fatigue). Pure: it takes what the Rider typed and
 * says either what to store or, for every problem, which field and why. Nothing
 * is stored unless every entered field is valid.
 */
import { MAX_RIDER_WEIGHT, MIN_RIDER_WEIGHT } from "./virtualSpeed.js";

export const MIN_FTP = 50;
export const MAX_FTP = 600;
export const MIN_THRESHOLD_HEART_RATE = 80;
export const MAX_THRESHOLD_HEART_RATE = 230;
export const MIN_STARTING_LOAD = 0;
export const MAX_STARTING_LOAD = 300;

export type RiderField =
  | "ftp"
  | "weight"
  | "thresholdHeartRate"
  | "startingFitness"
  | "startingFatigue"
  | "startingAsOf";

/** What the Rider typed, as text. Blank means not entered. */
export interface RiderEntry {
  readonly ftp?: string;
  readonly weight?: string;
  readonly thresholdHeartRate?: string;
  readonly startingFitness?: string;
  readonly startingFatigue?: string;
  /** Date as YYYY-MM-DD. */
  readonly startingAsOf?: string;
}

export interface RiderValues {
  readonly ftp?: number;
  readonly weight?: number;
  readonly thresholdHeartRate?: number;
  /** Present only when both Fitness and Fatigue were entered. */
  readonly startingForm?: {
    readonly fitness: number;
    readonly fatigue: number;
    readonly asOf: string;
  };
}

export interface RiderError {
  readonly field: RiderField;
  readonly message: string;
}

export type RiderResult =
  | { readonly ok: true; readonly values: RiderValues }
  | { readonly ok: false; readonly errors: readonly RiderError[] };

const blank = (text: string | undefined): boolean => (text ?? "").trim() === "";

function parseNumber(text: string): number {
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text.trim())
    ? Number(text)
    : Number.NaN;
}

/** A real calendar date written YYYY-MM-DD. */
export function isValidDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validates the Rider's entry. `today` (YYYY-MM-DD) is the latest date the
 * starting Fitness and Fatigue may apply to, and the date used when none is typed.
 */
export function validateRider(entry: RiderEntry, today: string): RiderResult {
  const errors: RiderError[] = [];
  const values: { -readonly [K in keyof RiderValues]: RiderValues[K] } = {};

  const number = (
    field: RiderField,
    label: string,
    text: string | undefined,
    min: number,
    max: number,
    unit: string,
    whole: boolean,
  ): number | undefined => {
    if (blank(text)) return undefined;
    const n = parseNumber(text ?? "");
    if (
      !Number.isFinite(n) ||
      n < min ||
      n > max ||
      (whole && !Number.isInteger(n))
    ) {
      errors.push({
        field,
        message: `${label} must be ${whole ? "a whole number" : "a number"} between ${min} and ${max}${unit}`,
      });
      return undefined;
    }
    return n;
  };

  const ftp = number("ftp", "FTP", entry.ftp, MIN_FTP, MAX_FTP, " W", true);
  if (ftp !== undefined) values.ftp = ftp;
  const weight = number(
    "weight",
    "Weight",
    entry.weight,
    MIN_RIDER_WEIGHT,
    MAX_RIDER_WEIGHT,
    " kg",
    false,
  );
  if (weight !== undefined) values.weight = weight;
  const thr = number(
    "thresholdHeartRate",
    "Threshold Heart Rate",
    entry.thresholdHeartRate,
    MIN_THRESHOLD_HEART_RATE,
    MAX_THRESHOLD_HEART_RATE,
    " bpm",
    true,
  );
  if (thr !== undefined) values.thresholdHeartRate = thr;

  const fitness = number(
    "startingFitness",
    "Starting Fitness",
    entry.startingFitness,
    MIN_STARTING_LOAD,
    MAX_STARTING_LOAD,
    "",
    false,
  );
  const fatigue = number(
    "startingFatigue",
    "Starting Fatigue",
    entry.startingFatigue,
    MIN_STARTING_LOAD,
    MAX_STARTING_LOAD,
    "",
    false,
  );
  const fitnessBlank = blank(entry.startingFitness);
  const fatigueBlank = blank(entry.startingFatigue);
  if (fitnessBlank !== fatigueBlank) {
    errors.push({
      field: fitnessBlank ? "startingFitness" : "startingFatigue",
      message:
        "Enter both starting Fitness and starting Fatigue, or leave both empty",
    });
  }

  const asOf = blank(entry.startingAsOf)
    ? today
    : (entry.startingAsOf ?? "").trim();
  if (!isValidDate(asOf)) {
    errors.push({
      field: "startingAsOf",
      message: "The date must be a real date written YYYY-MM-DD",
    });
  } else if (asOf > today) {
    errors.push({
      field: "startingAsOf",
      message: "The date cannot be in the future",
    });
  } else if (fitness !== undefined && fatigue !== undefined) {
    values.startingForm = { fitness, fatigue, asOf };
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, values };
}
