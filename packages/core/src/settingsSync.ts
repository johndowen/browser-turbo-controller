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
  "coach",
  "intervals",
  "intervalsCalendar",
  "spotifyTokens",
  "appleMusicToken",
  "spotifySources",
  "appleMusicSources",
  "seasonPlan",
  "seasonPlanAsked",
  "peakOfferDeclined",
  "rideDebrief",
  "aiToolsAdd",
  "whatsNewSeen",
] as const;

export const SECRET_SETTINGS = [
  "intervals",
  "intervalsCalendar",
  "spotifyTokens",
  "appleMusicToken",
] as const;
export type SettingKey = (typeof SYNCED_SETTINGS)[number];
export type SettingValues = Partial<Record<SettingKey, unknown>>;

export const isSettingKey = (key: string): key is SettingKey =>
  SYNCED_SETTINGS.some((k) => k === key);

export const MAX_FUTURE_MS = 60_000;
