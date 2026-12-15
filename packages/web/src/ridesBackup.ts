import {
  type Backup,
  backupChunks,
  type Library,
  restoreBackup,
} from "@turbo/core";
import type { startRidesSync } from "./ridesSync.js";

type RidesSync = Pick<ReturnType<typeof startRidesSync>, "rides" | "isDeleted">;

export async function backupThroughRides(
  sync: RidesSync,
  library: Library,
): Promise<string> {
  let text = "";
  for await (const chunk of backupChunks({
    profile: library.profileData,
    workouts: library.workouts,
    plans: library.plans,
    rideIds: await sync.rides.ids(),
    readRide: (id) => sync.rides.read(id),
  }))
    text += chunk;
  return text;
}

export async function restoreThroughRides(
  backup: Backup,
  sync: RidesSync,
  library: Library,
): Promise<number> {
  return restoreBackup(backup, {
    library,
    rides: sync.rides,
    isDeleted: (id) => sync.isDeleted(id),
  });
}
