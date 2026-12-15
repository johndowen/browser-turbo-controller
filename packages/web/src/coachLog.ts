import type { CoachCueKind, CoachStyle } from "@turbo/core";
import { riderKey } from "./riderSettingsKey.js";

const COACH_LOG_KEY = "turbo-coach-log";
export const COACH_LOG_RIDES = 10;

export interface CoachDelivery {
  readonly voice: "clip" | "built-in" | "none";
  readonly clip: "played" | "missing" | "failed";
}

export interface CoachLogEntry extends CoachDelivery {
  readonly seconds: number;
  readonly text: string;
  readonly tone: CoachStyle | null;
  readonly kind: CoachCueKind;
}

export interface CoachLogStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Stored = { id: string; entries: CoachLogEntry[] }[];

function deviceStorage(): CoachLogStorage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function isStoredRide(value: unknown): value is Stored[number] {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "entries" in value &&
    Array.isArray(value.entries)
  );
}

function load(storage: CoachLogStorage | null): Stored {
  try {
    const parsed: unknown = JSON.parse(
      storage?.getItem(riderKey(COACH_LOG_KEY)) ?? "[]",
    );
    return Array.isArray(parsed) ? parsed.filter(isStoredRide) : [];
  } catch {
    return [];
  }
}

function save(storage: CoachLogStorage | null, rides: Stored): void {
  try {
    storage?.setItem(riderKey(COACH_LOG_KEY), JSON.stringify(rides));
  } catch {
    return;
  }
}

export function readCoachLog(
  rideId: string,
  storage: CoachLogStorage | null = deviceStorage(),
): CoachLogEntry[] {
  const found = load(storage).find((r) => r.id === rideId);
  return found ? [...found.entries].sort((a, b) => a.seconds - b.seconds) : [];
}

export function writeCoachLog(
  rideId: string,
  entries: readonly CoachLogEntry[],
  storage: CoachLogStorage | null = deviceStorage(),
): void {
  const others = load(storage).filter((r) => r.id !== rideId);
  const next = [...others, { id: rideId, entries: [...entries] }];
  save(storage, next.slice(-COACH_LOG_RIDES));
}

export function clearCoachLog(
  rideId: string,
  storage: CoachLogStorage | null = deviceStorage(),
): void {
  save(
    storage,
    load(storage).filter((r) => r.id !== rideId),
  );
}

export function coachLogger(
  rideId: string,
  storage: CoachLogStorage | null = deviceStorage(),
) {
  const entries: CoachLogEntry[] = [];
  return {
    record(entry: CoachLogEntry, replace: boolean): void {
      if (replace) entries.pop();
      entries.push(entry);
      writeCoachLog(rideId, entries, storage);
    },
  };
}

export const builtInMoments = (entries: readonly CoachLogEntry[]) =>
  entries.filter((e) => e.voice === "built-in");
