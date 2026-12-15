import { type Analysis, analyseRide, type RideFileStore } from "@turbo/core";
import type { AccountRideAnswer } from "./ridesSync.js";

export async function openAccountRide(
  rideFiles: RideFileStore,
  id: string,
  download: ((id: string) => Promise<string[] | null>) | undefined,
): Promise<Analysis> {
  if (!(await rideFiles.ids()).includes(id) && download) {
    const lines = await download(id);
    if (lines) return analyseRide(lines);
  }
  return analyseRide(await rideFiles.read(id));
}

export interface OpenedRide {
  readonly analysis: Analysis;
  readonly noPower: boolean;
}

export const NO_POWER_NOTE = "This Ride has no power data in the account.";

export async function openRide(
  rideFiles: RideFileStore,
  id: string,
  loadRide: ((id: string) => Promise<AccountRideAnswer>) | undefined,
  inAccount: boolean,
): Promise<OpenedRide> {
  if (loadRide && inAccount) {
    const answer = await loadRide(id);
    if (answer.kind !== "found")
      throw new Error("The Ride could not be loaded.");
    return { analysis: answer.analysis, noPower: !answer.hasPower };
  }
  return {
    analysis: await openAccountRide(rideFiles, id, undefined),
    noPower: false,
  };
}
