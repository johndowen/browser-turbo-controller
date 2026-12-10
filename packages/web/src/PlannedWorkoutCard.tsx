import type { Library, PlannedWorkout } from "@turbo/core";
import { useRiderSettings } from "./accountSettings.js";
import { Button, Card } from "./components.js";
import { askConfirm } from "./confirm.js";
import { dayLabel, formatDuration } from "./format.js";
import { movePlanTo, type PlanOutcome, planDuration } from "./planning.js";

const planLoadText = (plan: PlannedWorkout) =>
  plan.load === null ? "Load: set your FTP" : `Load ${Math.round(plan.load)}`;

export function PlannedWorkoutCard({
  library,
  plan,
  date,
  today,
  onRide,
  onMoved,
  onRemoved,
  onFailed,
  onChange,
}: {
  library: Library;
  plan: PlannedWorkout;
  date: string;
  today: string;
  onRide?: ((plan: PlannedWorkout) => void) | undefined;
  onMoved?: ((message: string) => void) | undefined;
  onRemoved?: ((message: string) => void) | undefined;
  onFailed?: ((message: string) => void) | undefined;
  onChange: () => void;
}) {
  const rider = useRiderSettings(library);
  const seconds = planDuration(plan, rider.thresholdHeartRate);
  const move = async (to: string) => {
    if (!to) return;
    const outcome: PlanOutcome = await movePlanTo(
      library,
      date,
      to,
      askConfirm,
    );
    if (outcome.ok) {
      onMoved?.(`Moved to ${dayLabel(to)}`);
      onChange();
    } else if (!outcome.cancelled) onFailed?.(outcome.message);
  };
  const remove = async () => {
    try {
      await library.removePlan(date);
    } catch (e) {
      onFailed?.(e instanceof Error ? e.message : "Could not remove the Plan");
      return;
    }
    onRemoved?.(`Removed the Planned Workout for ${dayLabel(date)}`);
    onChange();
  };
  return (
    <Card compact>
      <b>{plan.name}</b>
      <span>
        {seconds === null ? "–" : formatDuration(seconds)} ·{" "}
        {planLoadText(plan)}
      </span>
      {onRide ? (
        <Button aria-label={`Ride ${plan.name}`} onClick={() => onRide(plan)}>
          Ride
        </Button>
      ) : null}
      <label className="plan-move">
        Move to
        <input
          type="date"
          min={today}
          value={date}
          onChange={(e) => void move(e.target.value)}
        />
      </label>
      <Button onClick={() => void remove()}>Remove</Button>
    </Card>
  );
}
