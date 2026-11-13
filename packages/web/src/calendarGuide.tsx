import { Button, EmptyState } from "./components.js";
import { Icon } from "./icons.js";

export function EmptyCalendar({
  onRide,
  onPlan,
}: {
  onRide: () => void;
  onPlan: () => void;
}) {
  return (
    <EmptyState
      className="calendar-empty-state"
      icon={<Icon name="calendar" />}
      title="Nothing on the Calendar yet"
      actions={
        <>
          <Button variant="primary" onClick={onRide}>
            Ride a Workout
          </Button>
          <Button onClick={onPlan}>Plan a Workout</Button>
        </>
      }
    >
      Finished Rides and planned Workouts show up here by day.
    </EmptyState>
  );
}
