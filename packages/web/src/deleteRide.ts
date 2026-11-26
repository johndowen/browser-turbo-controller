import {
  deleteConfirmation,
  type RideFileStore,
  type RideSummary,
  remainingCopiesNote,
  rideDeletion,
} from "@turbo/core";
import { clearCoachLog } from "./coachLog.js";
import { askConfirm } from "./confirm.js";
import { deletedRides } from "./deletedRides.js";
import { isSignedIn } from "./signedIn.js";
import { syncNow } from "./syncStatus.js";

export async function deleteRideWithApproval(
  ride: RideSummary,
  rideFiles: RideFileStore,
  intervalsConnected: boolean,
): Promise<string | null> {
  const when = new Date(ride.startedAt).toLocaleString();
  if (
    !(await askConfirm(deleteConfirmation(ride.name, when, await isSignedIn())))
  )
    return null;
  await rideDeletion({
    store: rideFiles,
    deleted: deletedRides,
    clearTraces: clearCoachLog,
  }).remove(ride.id);
  syncNow();
  return remainingCopiesNote(intervalsConnected);
}
