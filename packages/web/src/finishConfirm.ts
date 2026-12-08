import type { Ride } from "@turbo/core";
import { askConfirm, type ConfirmLabels } from "./confirm.js";

export const FINISH_QUESTION = "Finish and save this Ride?";
export const FINISH_LABELS: ConfirmLabels = {
  confirm: "Finish and save",
  cancel: "Keep riding",
};

export type Ask = (message: string, labels: ConfirmLabels) => Promise<boolean>;

/** Asks once; the Ride is only finished when the Rider confirms. */
export async function finishAfterAsking(
  ride: Pick<Ride, "finish">,
  ask: Ask = askConfirm,
): Promise<ReturnType<Ride["finish"]> | null> {
  if (!(await ask(FINISH_QUESTION, FINISH_LABELS))) return null;
  return ride.finish();
}
