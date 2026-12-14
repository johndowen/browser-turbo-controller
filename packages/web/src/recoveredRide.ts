import type { Devices, Ride, RideState } from "@turbo/core";

export function adoptConnectedTurbo(
  ride: Ride,
  devices: Pick<Devices, "turbo"> & Partial<Pick<Devices, "device">>,
): void {
  const real = devices.turbo;
  if (!real?.connected) return;
  const turbo = devices.device ? devices.device("turbo") : real;
  if (
    ride.state.pauseReason !== "crash-recovery" ||
    ride.state.turbo === "connected"
  )
    return;
  ride.pairTurbo(turbo);
}

export function adoptConnectedStrap(
  ride: Ride,
  devices: Pick<Devices, "strap" | "device">,
): void {
  if (!devices.strap?.connected) return;
  if (
    ride.state.pauseReason !== "crash-recovery" ||
    ride.state.heartRate === "connected"
  )
    return;
  ride.pairHeartRateStrap(devices.device("strap"));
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
