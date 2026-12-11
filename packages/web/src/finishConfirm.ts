import type { Ride } from "@turbo/core";
import {
  askConfirm,
  type ConfirmLabels,
  type ConfirmOptions,
} from "./confirm.js";

export const FINISH_QUESTION = "Finish and save this Ride?";
export const FINISH_LABELS: ConfirmLabels = {
  confirm: "Finish and save",
  cancel: "Keep riding",
};

export const FINISH_OPTIONS: ConfirmOptions = { anchor: "ride-chart" };

export type Ask = (
  message: string,
  labels: ConfirmLabels,
  options: ConfirmOptions,
) => Promise<boolean>;

export async function finishAfterAsking(
  ride: Pick<Ride, "finish">,
  ask: Ask = askConfirm,
): Promise<ReturnType<Ride["finish"]> | null> {
  if (!(await ask(FINISH_QUESTION, FINISH_LABELS, FINISH_OPTIONS))) return null;
  return ride.finish();
}
