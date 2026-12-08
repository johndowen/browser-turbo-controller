import type { BuilderMode, Profile, StartingForm } from "./library.js";

export const SYNCED_SETTINGS = [
  "ftp",
  "wPrime",
  "riderWeight",
  "thresholdHeartRate",
  "startingForm",
  "builderMode",
  "genre",
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
] as const;

export const SECRET_SETTINGS = [
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
] as const;
export type SettingKey = (typeof SYNCED_SETTINGS)[number];
export type SettingValues = Partial<Record<SettingKey, unknown>>;

export const isSettingKey = (key: string): key is SettingKey =>
  SYNCED_SETTINGS.some((k) => k === key);

export const MAX_FUTURE_MS = 60_000;

export const backoffMs = (failures: number): number =>
  Math.min(5_000 * 2 ** Math.max(0, failures - 1), 300_000);

export function settingsOfProfile(profile: Profile | null): SettingValues {
  if (!profile) return {};
  const values: SettingValues = {};
  if (profile.ftp !== null) values.ftp = profile.ftp;
  if (profile.wPrime !== undefined) values.wPrime = profile.wPrime;
  if (profile.riderWeight !== undefined)
    values.riderWeight = profile.riderWeight;
  if (profile.thresholdHeartRate !== undefined)
    values.thresholdHeartRate = profile.thresholdHeartRate;
  if (profile.startingForm !== undefined)
    values.startingForm = profile.startingForm;
  if (profile.builderMode !== undefined)
    values.builderMode = profile.builderMode;
  if (profile.intervals !== undefined) values.intervals = profile.intervals;
  return values;
}

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isStartingForm = (v: unknown): v is StartingForm =>
  typeof v === "object" &&
  v !== null &&
  "fitness" in v &&
  isNumber(v.fitness) &&
  "fatigue" in v &&
  isNumber(v.fatigue) &&
  "asOf" in v &&
  typeof v.asOf === "string";
const isIntervals = (v: unknown): v is { athleteId: string; apiKey: string } =>
  typeof v === "object" &&
  v !== null &&
  "athleteId" in v &&
  typeof v.athleteId === "string" &&
  "apiKey" in v &&
  typeof v.apiKey === "string";
const isBuilderMode = (v: unknown): v is BuilderMode =>
  v === "visual" || v === "text";

export function applySettingsToProfile(
  profile: Profile | null,
  values: SettingValues,
): Profile {
  const {
    ftp,
    wPrime,
    riderWeight,
    thresholdHeartRate,
    startingForm,
    builderMode,
    intervals,
    ...rest
  } = profile ?? { ftp: null };
  const pick = <T>(
    key: SettingKey,
    current: T | undefined,
    ok: (v: unknown) => v is T,
  ): T | undefined =>
    !(key in values) ? current : ok(values[key]) ? values[key] : undefined;
  const nextFtp = pick("ftp", ftp ?? undefined, isNumber);
  const nextWPrime = pick("wPrime", wPrime, isNumber);
  const weight = pick("riderWeight", riderWeight, isNumber);
  const heartRate = pick("thresholdHeartRate", thresholdHeartRate, isNumber);
  const form = pick("startingForm", startingForm, isStartingForm);
  const mode = pick("builderMode", builderMode, isBuilderMode);
  const connection = pick("intervals", intervals, isIntervals);
  return {
    ...rest,
    ftp: nextFtp ?? null,
    ...(nextWPrime !== undefined && { wPrime: nextWPrime }),
    ...(weight !== undefined && { riderWeight: weight }),
    ...(heartRate !== undefined && { thresholdHeartRate: heartRate }),
    ...(form !== undefined && { startingForm: form }),
    ...(mode !== undefined && { builderMode: mode }),
    ...(connection !== undefined && {
      intervals: { athleteId: connection.athleteId, apiKey: connection.apiKey },
    }),
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function changedSettings(
  before: SettingValues,
  after: SettingValues,
): SettingValues {
  const changes: SettingValues = {};
  for (const key of SYNCED_SETTINGS) {
    if (same(before[key], after[key])) continue;
    changes[key] = after[key] ?? null;
  }
  return changes;
}
