import { Button, EmptyState } from "./components.js";
import { Icon } from "./icons.js";

/** One line saying what the Calendar is for. */
export function CalendarExplainer() {
  return (
    <p className="calendar-explainer">
      Your Rides and planned Workouts by week, with the Load each adds up to.
    </p>
  );
}

/** Collapsed-by-default key to the card colours and weekly totals. */
export function CalendarLegend() {
  return (
    <details className="calendar-legend">
      <summary>What the cards and totals mean</summary>
      <ul>
        <li>
          <b>Ride card</b> – a Ride you finished or imported. Choose it to see
          its Analysis.
        </li>
        <li>
          <b>Plan card</b> – a Workout planned for a day. A Ride on that day
          replaces it and shows the percent of planned Load achieved.
        </li>
        <li>
          <b>Not ridden</b> – a past plan with no Ride. Muted, not an error.
        </li>
        <li>
          <b>Weekly totals</b> – planned Load, ridden Load and end-of-week
          Fitness, Fatigue and Form. <i>Projected</i> means the week still has
          days to come, so the numbers assume you ride the plan.
        </li>
      </ul>
    </details>
  );
}

/** Empty Calendar: one primary action to ride, one secondary action to plan. */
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
