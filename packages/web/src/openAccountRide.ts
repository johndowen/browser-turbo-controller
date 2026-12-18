import { type Analysis, analyseRide } from "@turbo/core";
import type { AccountRideAnswer } from "./ridesSync.js";
import type { WaitingRides } from "./waitingRides.js";

export interface OpenedRide {
  readonly analysis: Analysis;
  readonly noPower: boolean;
}

export const NO_POWER_NOTE = "This Ride has no power data in the account.";

export async function openRide(
  waiting: WaitingRides,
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
  const lines = await waiting.lines(id);
  if (!lines) throw new Error("The Ride could not be loaded.");
  return { analysis: analyseRide(lines), noPower: false };
}
