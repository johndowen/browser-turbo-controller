import {
  type CoachStyle,
  coachStyleFrom,
  DEFAULT_COACH_STYLE,
} from "@turbo/core";
import { riderKey } from "./riderSettingsKey.js";

export interface CoachSettings {
  readonly on: boolean;
  readonly volume: number;
  readonly style: CoachStyle;
}

export const COACH_STORAGE_KEY = "turbo-coach";
const DEFAULT_COACH: CoachSettings = {
  on: false,
  volume: 1,
  style: DEFAULT_COACH_STYLE,
};

export interface CoachStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function deviceStorage(): CoachStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function readCoach(
  storage: CoachStorage | null = deviceStorage(),
): CoachSettings {
  try {
    const raw = storage?.getItem(riderKey(COACH_STORAGE_KEY));
    if (!raw) return DEFAULT_COACH;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return DEFAULT_COACH;
    const on = "on" in parsed ? parsed.on : false;
    const volume = "volume" in parsed ? parsed.volume : null;
    const style = "style" in parsed ? parsed.style : null;
    return {
      style: coachStyleFrom(style),
      on: on === true,
      volume:
        typeof volume === "number" && volume >= 0 && volume <= 1
          ? volume
          : DEFAULT_COACH.volume,
    };
  } catch {
    return DEFAULT_COACH;
  }
}

export function saveCoach(
  settings: CoachSettings,
  storage: CoachStorage | null = deviceStorage(),
): void {
  try {
    storage?.setItem(riderKey(COACH_STORAGE_KEY), JSON.stringify(settings));
  } catch {}
}

const VOLUME_STEP = 0.05;

export function coachKey(
  settings: CoachSettings,
  key: string,
): CoachSettings | null {
  const volume = (change: number) =>
    Math.round(Math.min(1, Math.max(0, settings.volume + change)) * 100) / 100;
  switch (key) {
    case "c":
    case "C":
      return { ...settings, on: !settings.on };
    case "+":
    case "=":
      return { ...settings, volume: volume(VOLUME_STEP) };
    case "-":
      return { ...settings, volume: volume(-VOLUME_STEP) };
    default:
      return null;
  }
}

export function coachSettingsFrom(value: unknown): CoachSettings {
  const raw = JSON.stringify(value ?? null);
  return readCoach({ getItem: () => raw, setItem: () => undefined });
}
