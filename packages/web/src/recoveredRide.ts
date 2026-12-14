import type { Devices, Ride, RideState } from "@turbo/core";

export function adoptConnectedTurbo(
  ride: Ride,
  devices: Pick<Devices, "turbo"> & Partial<Pick<Devices, "strap">>,
): void {
  const strap = devices.strap;
  if (
    strap?.connected &&
    ride.state.pauseReason === "crash-recovery" &&
    ride.state.heartRate === "dropped"
  )
    ride.pairHeartRateStrap(strap);
  const turbo = devices.turbo;
  if (!turbo?.connected) return;
  if (
    ride.state.pauseReason !== "crash-recovery" ||
    ride.state.turbo === "connected"
  )
    return;
  ride.pairTurbo(turbo);
}

export function recoveredStatus(state: RideState): {
  readonly text: string;
  readonly needsDevices: boolean;
} {
  return state.turbo === "connected"
    ? {
        text: "Paused: recovered after a crash. The Turbo is connected. Resume when you are ready",
        needsDevices: false,
      }
    : {
        text: "Paused: recovered after a crash. No Turbo is connected",
        needsDevices: true,
      };
}
