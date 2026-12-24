import { backoffMs } from "./saveModule.js";
export const SYNCED_SETTINGS = [
  "ftp",
  "wPrime",
  "riderWeight",
  "thresholdHeartRate",
  "birthYear",
  "compareWith",
  "startingForm",
  "builderMode",
  "genre",
  "intervals",
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
  "seasonPlan",
  "seasonPlanAsked",
  "peakOfferDeclined",
  "rideDebrief",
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

export { backoffMs };
