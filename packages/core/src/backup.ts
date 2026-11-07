/**
 * Backing up all of the Rider's data to one file: the Profile, the Workout
 * Library and every Ride File, and nothing else. The Profile is copied field
 * by field so credentials (the intervals.icu key now, tokens later) can never
 * reach the file (ADR 0005). The file records a version so a later restore can
 * tell which layout it is reading.
 */
import type { Profile, StoredWorkout } from "./library.js";

export const BACKUP_VERSION = 1;

export interface BackupInput {
  readonly profile: Profile;
  readonly workouts: readonly StoredWorkout[];
  /** The ids of every stored Ride File. */
  readonly rideIds: readonly string[];
  /** A Ride File's lines, oldest first. */
  readonly readRide: (id: string) => Promise<readonly string[]>;
}

/** The Profile fields a backup keeps. Anything not listed here is left out. */
function backedUpProfile(profile: Profile): Profile {
  return {
    ftp: profile.ftp,
    ...(profile.riderWeight !== undefined ? { riderWeight: profile.riderWeight } : {}),
    ...(profile.thresholdHeartRate !== undefined ? { thresholdHeartRate: profile.thresholdHeartRate } : {}),
    ...(profile.startingForm !== undefined ? { startingForm: profile.startingForm } : {}),
    ...(profile.uploadedRides !== undefined ? { uploadedRides: profile.uploadedRides } : {}),
  };
}

/**
 * The backup file as consecutive pieces of JSON text. Joined in order they
 * form one JSON document. Each Ride File is read and turned into text on its
 * own, so with many Rides the work is spread over many asynchronous steps
 * instead of one long block, and only one Ride File is in memory at a time.
 */
export async function* backupChunks(input: BackupInput): AsyncGenerator<string, void, void> {
  const head = {
    version: BACKUP_VERSION,
    profile: backedUpProfile(input.profile),
    workouts: input.workouts.map((w) => ({ id: w.id, name: w.name, text: w.text })),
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
