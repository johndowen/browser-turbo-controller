import type { ConnectedDevices, Ride, RideState } from "@turbo/core";

/**
 * A Ride recovered after a crash takes the Turbo that has connected on its own.
 * The Ride stays Paused: only the Rider choosing Resume continues it.
 * Does nothing when no Turbo is connected or the Ride already has one.
 */
export function adoptConnectedTurbo(
  ride: Ride,
  devices: Pick<ConnectedDevices, "turbo">,
): void {
  const turbo = devices.turbo;
  if (!turbo?.connected) return;
  if (
    ride.state.pauseReason !== "crash-recovery" ||
    ride.state.turbo === "connected"
  )
    return;
  ride.pairTurbo(turbo);
}

/** What the status line says about a Ride recovered after a crash. */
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
