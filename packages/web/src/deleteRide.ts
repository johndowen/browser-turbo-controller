import {
  deleteConfirmation,
  type RideSummary,
  remainingCopiesNote,
} from "@turbo/core";
import { clearCoachLog } from "./coachLog.js";
import { askConfirm } from "./confirm.js";
import { isSignedIn } from "./signedIn.js";
import { syncNow } from "./syncStatus.js";

export async function deleteRideWithApproval(
  ride: RideSummary,
  deleteRide: (id: string) => Promise<void>,
  intervalsConnected: boolean,
): Promise<string | null> {
  const when = new Date(ride.startedAt).toLocaleString();
  if (
    !(await askConfirm(deleteConfirmation(ride.name, when, await isSignedIn())))
  )
    return null;
  await deleteRide(ride.id);
  clearCoachLog(ride.id);
  syncNow();
  return remainingCopiesNote(intervalsConnected);
}
