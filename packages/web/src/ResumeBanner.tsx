import type { InterruptedRide } from "@turbo/core";
import { Button } from "./components.js";
import { formatClock } from "./format.js";

/** A slim banner on Workouts when a Ride was interrupted: Resume it or Discard it. */
export function ResumeBanner({
  interrupted,
  onResume,
  onDiscard,
}: {
  interrupted: InterruptedRide;
  onResume: () => void;
  onDiscard: () => void;
}) {
  return (
    <section role="alert" className="app-interrupted resume-banner">
      <span>
        <b>{interrupted.state.name}</b> was interrupted at{" "}
        {formatClock(interrupted.state.workoutSeconds)}.
      </span>
      <span className="resume-banner__actions">
        <Button variant="primary" compact onClick={onResume}>
          Resume Ride
        </Button>
        <Button variant="danger" compact onClick={onDiscard}>
          Discard…
        </Button>
      </span>
    </section>
  );
}
