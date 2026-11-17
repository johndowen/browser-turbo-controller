import type { Device } from "@turbo/core";

export function rideStrap(
  real: Device | null | undefined,
  simulatorChosen: boolean,
  simulated: Device,
): Device | null {
  if (real) return real;
  return simulatorChosen ? simulated : null;
}
