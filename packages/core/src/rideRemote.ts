/**
 * The Remote during a Ride: Start toggles Paused, d-pad up/down or RB/LB change
 * the Intensity Adjustment by 1%. Works on abstract Remote inputs, so any input
 * device can drive it. A held direction's auto-repeats are ignored, so holding a
 * button never adjusts faster than one press.
 */
import type { RemoteInput } from "./remote.js";
import type { ActionResult, Ride } from "./ride.js";

export interface RideRemote {
  /**
   * Applies an input to the Ride. Returns the outcome, or null when the input
   * is not a Ride control (navigation) or is an ignored repeat.
   */
  handle(input: RemoteInput, repeat: boolean): ActionResult | null;
}

/** Whether this input is one the Remote uses to control a Ride. */
export function isRideControl(input: RemoteInput): boolean {
  return (
    input === "start" ||
    input === "up" ||
    input === "down" ||
    input === "next" ||
    input === "previous"
  );
}

export function rideRemote(ride: Ride): RideRemote {
  return {
    handle(input, repeat) {
      if (!isRideControl(input) || repeat) return null;
      switch (input) {
        case "start":
          return ride.state.phase === "paused" ? ride.resume() : ride.pause();
        case "up":
        case "next":
          return ride.adjust(1);
        default:
          return ride.adjust(-1);
      }
    },
  };
}
