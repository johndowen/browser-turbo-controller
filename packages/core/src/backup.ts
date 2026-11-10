/**
 * Backing up all of the Rider's data to one file: the Profile, the Workout
 * Library and every Ride File, and nothing else. The Profile is copied field
 * by field so credentials (the intervals.icu key now, tokens later) can never
 * reach the file (ADR 0005). Known devices are left out too: a device
 * identifier means nothing in another browser (ADR 0010). The file records a
 * version so a later restore can tell which layout it is reading.
 */

import type { DeviceMemory } from "./deviceSearch.js";
import type {
  Library,
  Profile,
  StartingForm,
  StoredWorkout,
} from "./library.js";
import type { PlannedWorkout } from "./plannedWorkouts.js";
import { isValidDate } from "./profile.js";
import type { RideFileStore } from "./ridefile.js";
import { isThemeChoice } from "./theme.js";

export const BACKUP_VERSION = 1;

export interface BackupInput {
  readonly profile: Profile;
  readonly workouts: readonly StoredWorkout[];
  /** Planned Workouts. Backups made before they existed have none. */
  readonly plans?: readonly PlannedWorkout[];
  /** The ids of every stored Ride File. */
  readonly rideIds: readonly string[];
  /** A Ride File's lines, oldest first. */
  readonly readRide: (id: string) => Promise<readonly string[]>;
}

/** The Profile fields a backup keeps. Anything not listed here is left out. */
function backedUpProfile(profile: Profile): Profile {
  return {
    ftp: profile.ftp,
    ...(profile.riderWeight !== undefined
      ? { riderWeight: profile.riderWeight }
      : {}),
    ...(profile.thresholdHeartRate !== undefined
      ? { thresholdHeartRate: profile.thresholdHeartRate }
      : {}),
    ...(profile.startingForm !== undefined
      ? { startingForm: profile.startingForm }
      : {}),
    ...(profile.theme !== undefined ? { theme: profile.theme } : {}),
    ...(profile.uploadedRides !== undefined
      ? { uploadedRides: profile.uploadedRides }
      : {}),
  };
}

/**
 * The backup file as consecutive pieces of JSON text. Joined in order they
 * form one JSON document. Each Ride File is read and turned into text on its
 * own, so with many Rides the work is spread over many asynchronous steps
 * instead of one long block, and only one Ride File is in memory at a time.
 */
export async function* backupChunks(
  input: BackupInput,
): AsyncGenerator<string, void, void> {
  const head = {
    version: BACKUP_VERSION,
    profile: backedUpProfile(input.profile),
    workouts: input.workouts.map((w) => ({
      id: w.id,
      name: w.name,
      text: w.text,
    })),
    plans: (input.plans ?? []).map((p) => ({
      date: p.date,
      name: p.name,
      text: p.text,
      load: p.load,
    })),
  };
  yield `${JSON.stringify(head).slice(0, -1)},"rides":[`;
  let first = true;
  for (const id of input.rideIds) {
    const lines = await input.readRide(id);
    yield `${first ? "" : ","}${JSON.stringify({ id, lines })}`;
    first = false;
  }
  yield "]}";
}

/** The whole backup as one string. */
export async function serialiseBackup(input: BackupInput): Promise<string> {
  let text = "";
  for await (const chunk of backupChunks(input)) text += chunk;
  return text;
}

export interface Backup {
  readonly profile: Profile;
  readonly workouts: readonly StoredWorkout[];
  readonly plans: readonly PlannedWorkout[];
  readonly rides: readonly {
    readonly id: string;
    readonly lines: readonly string[];
  }[];
}

export type BackupParse =
  | { readonly ok: true; readonly backup: Backup }
  | { readonly ok: false; readonly message: string };

const damaged = (why: string): BackupParse => ({
  ok: false,
  message: `This is not a usable backup file (${why}). Nothing was changed.`,
});

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

function readProfile(v: unknown): Profile | null {
  if (!isObj(v) || !(v.ftp === null || isNum(v.ftp))) return null;
  for (const key of ["riderWeight", "thresholdHeartRate"])
    if (v[key] !== undefined && !isNum(v[key])) return null;
  let startingForm: StartingForm | undefined;
  if (v.startingForm !== undefined) {
    const f = v.startingForm;
    if (
      !isObj(f) ||
      !isNum(f.fitness) ||
      !isNum(f.fatigue) ||
      typeof f.asOf !== "string"
    )
      return null;
    startingForm = { fitness: f.fitness, fatigue: f.fatigue, asOf: f.asOf };
  }
  if (v.theme !== undefined && !isThemeChoice(v.theme)) return null;
  if (v.uploadedRides !== undefined && !isStrings(v.uploadedRides)) return null;
  return {
    ftp: v.ftp,
    ...(v.riderWeight !== undefined
      ? { riderWeight: v.riderWeight as number }
      : {}),
    ...(v.thresholdHeartRate !== undefined
      ? { thresholdHeartRate: v.thresholdHeartRate as number }
      : {}),
    ...(startingForm ? { startingForm } : {}),
    ...(v.theme !== undefined ? { theme: v.theme } : {}),
    ...(v.uploadedRides !== undefined
      ? { uploadedRides: v.uploadedRides as string[] }
      : {}),
  };
}

/**
 * Reads a backup file's text and checks all of it. Nothing is applied here:
 * a file that is empty, damaged, of an unknown version or from a newer
 * version is refused with a plain message, so the caller can stop before any
 * existing data is touched.
 */
export function parseBackup(text: string): BackupParse {
  if (text.trim() === "")
    return {
      ok: false,
      message: "This backup file is empty. Nothing was changed.",
    };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return damaged("it is not readable");
  }
  if (!isObj(raw)) return damaged("it is not a backup");
  if (!Number.isInteger(raw.version) || (raw.version as number) < 1) {
    return {
      ok: false,
      message: "This backup file has an unknown version. Nothing was changed.",
    };
  }
  if ((raw.version as number) > BACKUP_VERSION) {
    return {
      ok: false,
      message:
        "This backup was made by a newer version of the app. Update the app to restore it. Nothing was changed.",
    };
  }
  const profile = readProfile(raw.profile);
  if (!profile) return damaged("the Profile is damaged");
  if (!Array.isArray(raw.workouts)) return damaged("the Workouts are missing");
  const workouts: StoredWorkout[] = [];
  for (const w of raw.workouts) {
    if (
      !isObj(w) ||
      typeof w.id !== "string" ||
      typeof w.name !== "string" ||
      typeof w.text !== "string"
    )
      return damaged("a Workout is damaged");
    workouts.push({ id: w.id, name: w.name, text: w.text });
  }
  const plans: PlannedWorkout[] = [];
  if (raw.plans !== undefined) {
    if (!Array.isArray(raw.plans))
      return damaged("the Planned Workouts are damaged");
    for (const p of raw.plans) {
      if (
        !isObj(p) ||
        typeof p.date !== "string" ||
        !isValidDate(p.date) ||
        typeof p.name !== "string" ||
        typeof p.text !== "string" ||
        !(p.load === null || isNum(p.load))
      )
        return damaged("a Planned Workout is damaged");
      plans.push({ date: p.date, name: p.name, text: p.text, load: p.load });
    }
  }
  if (!Array.isArray(raw.rides)) return damaged("the Ride Files are missing");
  const rides: { id: string; lines: string[] }[] = [];
  for (const r of raw.rides) {
    if (
      !isObj(r) ||
      typeof r.id !== "string" ||
      r.id === "" ||
      !isStrings(r.lines)
    )
      return damaged("a Ride File is damaged");
    rides.push({ id: r.id, lines: r.lines });
  }
  return { ok: true, backup: { profile, workouts, plans, rides } };
}

async function clearRides(rides: RideFileStore): Promise<void> {
  for (const id of await rides.ids()) rides.file(id).clear();
}

/**
 * Replaces all existing data with a parsed backup. The Rider must already
 * have accepted the replace warning. The intervals.icu key is not restored.
 */
export async function restoreBackup(
  backup: Backup,
  target: { readonly library: Library; readonly rides: RideFileStore },
): Promise<void> {
  await clearRides(target.rides);
  for (const ride of backup.rides) {
    const file = target.rides.file(ride.id);
    for (const line of ride.lines) file.append(line);
  }
  await target.library.replaceAll(
    backup.profile,
    backup.workouts,
    backup.plans,
  );
}

/** Removes the Profile, every Workout, every Ride File and every Known device. */
export async function deleteAllData(target: {
  readonly library: Library;
  readonly rides: RideFileStore;
  readonly devices: Pick<DeviceMemory, "clear">;
}): Promise<void> {
  await clearRides(target.rides);
  await target.library.clearAll();
  target.devices.clear();
}
